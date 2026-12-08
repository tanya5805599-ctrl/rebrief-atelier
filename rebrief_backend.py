"""Stateless local API adapters. Python 3.10+, standard library only.

The browser still owns projects, tools and credentials. No data or API keys
are persisted here. Provider responses and exceptions are never echoed raw.
"""
from __future__ import annotations

import base64
import binascii
from dataclasses import dataclass, field
import http.client
import ipaddress
import json
import math
from pathlib import Path
import re
import socket
import ssl
import threading
import time
from urllib.parse import quote, urlsplit, urlunsplit
import zlib

MIB = 1024 * 1024
PROTOCOL = json.loads(Path(__file__).with_name('protocol.json').read_text('utf-8'))
TOOLS = PROTOCOL['tools']
STYLES = ['swiss', 'editorial', 'organic', 'eastern', 'geometric', 'retro']
OBJECTS = ['box', 'bottle', 'giftbox', 'pouch', 'set', 'tote', 'postcard', 'pin', 'sticker', 'mug', 'giftset', 'poster', 'social', 'business-card', 'brochure', 'brandboard', 'banner']
IDENTIFIER = re.compile(r'[A-Za-z0-9_-]{1,128}\Z')
PARAMETERS = set('model messages tools tool_choice max_tokens max_completion_tokens stream prompt size quality n response_format output_format reasoning_effort input api_key'.split())


class ApiError(Exception):
    def __init__(self, status, code, message, **details):
        super().__init__(message)
        self.status, self.code, self.message, self.details = status, code, message, details


def invalid(message):
    raise ApiError(400, 'invalid_request', message)


def string(value, maximum, name, minimum=0):
    if not isinstance(value, str) or not minimum <= len(value) <= maximum:
        invalid(f'{name}格式不正确或超出长度限制。')
    return value


def dumps(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def loads(value):
    # Reject NaN/Infinity, which JSON.parse on the original frontend also rejects.
    return json.loads(value, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Invalid JSON number')))


@dataclass
class Result:
    status: int
    data: bytes
    headers: dict = field(default_factory=dict)


def reply(value, status=200):
    return Result(status, dumps(value).encode('utf-8'), {'Content-Type': 'application/json; charset=utf-8'})


def error_reply(error):
    return reply({'error': {'code': error.code, 'message': error.message, **error.details}}, error.status)


def public_url(value, image=False):
    string(value, 2048, 'API 地址', 1)
    if re.search(r'[\x00-\x20\x7f\\]', value):
        invalid('请输入有效的 HTTPS API 地址。')
    try:
        u = urlsplit(value)
        host = (u.hostname or '').lower().rstrip('.')
        if u.scheme != 'https' or u.username is not None or u.password is not None or u.fragment or '#' in value or (not image and '?' in value) or u.port not in (None, 443):
            invalid('API 地址需为无账号、查询参数或片段的标准 HTTPS 地址。')
    except ValueError:
        invalid('请输入有效的 HTTPS API 地址。')
    if ('.' not in host or ':' in host or re.fullmatch(r'[0-9.]+', host)
            or re.search(r'(?:^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example)$', host)
            or re.match(r'(metadata|kubernetes|localhost)(\.|$)', host)
            or host.endswith('.arpa')
            or re.search(r'(?:^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me)$', host)):
        invalid('API 地址必须指向公开的 HTTPS 服务，不能使用本机、内网或 IP 地址。')
    if not re.fullmatch(r'[a-z0-9][a-z0-9.-]*[a-z0-9]', host) or any(not p or p.startswith('-') or p.endswith('-') or len(p) > 63 for p in host.split('.')):
        invalid('API 主机名格式不正确。')
    try:
        socket.inet_aton(host)  # Reject alternate IPv4 spellings, without DNS.
    except OSError:
        pass
    else:
        invalid('API 地址不能使用 IP 地址。')
    return urlunsplit(('https', host, u.path or '/', u.query, ''))


_PRIVATE_V4 = tuple(ipaddress.ip_network(n) for n in (
    '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8',
    '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24',
    '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24',
    '203.0.113.0/24', '224.0.0.0/3'))
_GLOBAL_V6 = ipaddress.ip_network('2000::/3')
_SPECIAL_V6 = tuple(ipaddress.ip_network(n) for n in ('2001::/23', '2001:db8::/32', '2002::/16', '3fff::/16'))


def is_public_address(address):
    try:
        if '%' in address:
            return False
        ip = ipaddress.ip_address(address)
        return (not any(ip in n for n in _PRIVATE_V4) if ip.version == 4
                else ip in _GLOBAL_V6 and not any(ip in n for n in _SPECIAL_V6))
    except ValueError:
        return False


def public_addresses(host, resolver=None):
    records = (resolver or socket.getaddrinfo)(host, 443, type=socket.SOCK_STREAM)
    if not records or any(not is_public_address(r[4][0]) for r in records):
        raise OSError('Public provider addresses required')
    return records


class Cancellation:
    def __init__(self):
        self.event = threading.Event()
        self._lock = threading.Lock()
        self._callbacks = set()

    def check(self):
        if self.event.is_set():
            raise ApiError(499, 'request_cancelled', '请求已取消。')

    def cancel(self):
        self.event.set()
        with self._lock:
            callbacks = list(self._callbacks)
        for fn in callbacks:
            fn()

    def add(self, fn):
        with self._lock:
            self._callbacks.add(fn)
        if self.event.is_set():
            fn()

    def remove(self, fn):
        with self._lock:
            self._callbacks.discard(fn)


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    """Use the validated DNS addresses for the actual socket, retaining TLS SNI."""
    def __init__(self, host, addresses, deadline, cancel):
        context = ssl.create_default_context()
        context.set_alpn_protocols(['http/1.1'])
        super().__init__(host, timeout=10, context=context)
        self.addresses, self.deadline, self.cancel = addresses, deadline, cancel
        self.active_socket = None

    def remaining(self):
        self.cancel.check()
        left = self.deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError()
        return left

    def interrupt(self):
        sock = self.active_socket
        if sock:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def connect(self):
        last = OSError('Provider unavailable')
        for family, socktype, proto, _, address in self.addresses:
            raw = socket.socket(family, socktype, proto)
            self.active_socket = raw
            try:
                raw.settimeout(min(10, self.remaining()))
                raw.connect(address)
                self.cancel.check()
                raw.settimeout(self.remaining())
                self.sock = self._context.wrap_socket(raw, server_hostname=self.host)
                self.active_socket = self.sock
                self.cancel.check()
                return
            except Exception as error:
                raw.close()
                if not isinstance(error, OSError):
                    raise
                last = error
        raise last


def https_request(url, *, method='GET', headers=None, body=None, limit=512 * 1024,
                  timeout=90, cancel=None):
    """No redirects or environment proxy; bounded bytes, deadline and DNS pinning."""
    target = public_url(url, image=True)
    u = urlsplit(target)
    cancel = cancel or Cancellation()
    cancel.check()
    deadline = time.monotonic() + timeout
    conn = PinnedHTTPSConnection(u.hostname, public_addresses(u.hostname), deadline, cancel)
    cancel.add(conn.interrupt)
    response = None
    try:
        path = quote(u.path or '/', safe="/%:@!$&'()*+,;=-._~") + ('?' + quote(u.query, safe="%=&/:?+,-._~") if u.query else '')
        outgoing = dict(headers or {})
        outgoing['Accept-Encoding'] = 'identity'
        conn.request(method, path, body=body, headers=outgoing)
        conn.sock.settimeout(conn.remaining())
        response = conn.getresponse()
        response_headers = {k.lower(): v for k, v in response.getheaders()}
        # No need to consume arbitrary provider error pages or redirect bodies.
        read_limit = limit if 200 <= response.status < 300 else 16 * 1024
        reported = response_headers.get('content-length', '')
        if reported.isdigit() and int(reported) > read_limit:
            if not 200 <= response.status < 300:
                return Result(response.status, b'', response_headers)
            raise ApiError(413, 'payload_too_large', '数据超出当前工作台的处理限制。')
        encoding = response_headers.get('content-encoding', 'identity').lower()
        decoder = zlib.decompressobj(31 if encoding == 'gzip' else 15) if encoding in ('gzip', 'deflate') else None
        if encoding not in ('', 'identity', 'gzip', 'deflate'):
            raise ApiError(502, 'invalid_provider_response', 'API 返回了不支持的压缩格式。')
        chunks, length, received = [], 0, 0
        while not response.isclosed():
            if conn.active_socket:
                conn.active_socket.settimeout(conn.remaining())
            else:
                conn.remaining()
            chunk = response.read1(min(65536, read_limit - length + 1))
            if not chunk:
                break
            received += len(chunk)
            if decoder:
                chunk = decoder.decompress(chunk, read_limit - length + 1)
            length += len(chunk)
            if length > read_limit:
                raise ApiError(413, 'payload_too_large', '数据超出当前工作台的处理限制。')
            chunks.append(chunk)
        if decoder and not decoder.eof:
            raise ApiError(502, 'invalid_provider_response', 'API 返回的数据不完整。')
        if reported.isdigit() and received != int(reported):
            raise ApiError(502, 'invalid_provider_response', 'API 返回的数据不完整。')
        cancel.check()
        return Result(response.status, b''.join(chunks), response_headers)
    finally:
        cancel.remove(conn.interrupt)
        if response:
            response.close()
        conn.close()
        if conn.active_socket:
            conn.active_socket.close()


def connection(value, kind):
    if not isinstance(value, dict):
        invalid('请先配置 API 连接。')
    url = public_url(value.get('baseUrl') or 'https://api.openai.com/v1')
    key = string(value.get('apiKey'), 4096, 'API Key', 1).strip()
    if not re.fullmatch(r'[!-~]+', key):
        invalid('API Key 含有无效字符。')
    model = string(value.get('model') or ('gpt-image-1.5' if kind == 'images' else 'gpt-4o-mini'), 160, '模型名称', 1).strip()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:/-]*', model):
        invalid('模型名称只能包含字母、数字及 . _ : / -。')
    u = urlsplit(url)
    if re.search(r'/responses/?$', u.path):
        invalid('当前工作台使用 Chat Completions 协议，请填写 API 根地址（例如 /v1）；暂不支持 Responses 专用地址。')
    path = re.sub(r'/(chat/completions|images/generations)/?$', '', u.path).rstrip('/')
    if not path and u.hostname == 'api.openai.com':
        path = '/v1'
    return {'url': urlunsplit(('https', u.hostname, path, '', '')), 'apiKey': key, 'model': model}


def tool_arguments(name, raw, provider=False):
    def fail():
        raise ApiError(502 if provider else 400, 'invalid_provider_response' if provider else 'invalid_request', '工具参数不符合工作台约定，请重新发起。')
    if not isinstance(raw, str) or len(raw) > 12000:
        fail()
    try:
        args = loads(raw)
    except (ValueError, RecursionError):
        fail()
    if not isinstance(args, dict):
        fail()
    if name == 'get_project_context' and args:
        fail()
    if name == 'search_references' and (set(args) != {'query'} or not isinstance(args.get('query'), str) or len(args['query']) > 500):
        fail()
    if name == 'create_design_tasks':
        tasks = args.get('tasks')
        if set(args) != {'tasks'} or not isinstance(tasks, list) or not 1 <= len(tasks) <= 8:
            fail()
        for task in tasks:
            if (not isinstance(task, dict) or set(task) - {'title', 'stage', 'priority', 'reason'}
                    or not isinstance(task.get('title'), str) or not task['title'].strip() or len(task['title']) > 180
                    or type(task.get('stage')) is not int or not 0 <= task['stage'] <= 5
                    or task.get('priority') not in ('normal', 'high') or not isinstance(task.get('reason'), str) or len(task['reason']) > 1000):
                fail()
    if name == 'generate_design_image' and (set(args) != {'prompt', 'style', 'objectType'}
            or not isinstance(args.get('prompt'), str) or not args['prompt'].strip() or len(args['prompt']) > 6000
            or args.get('style') not in STYLES or args.get('objectType') not in OBJECTS):
        fail()
    return args


def tools_for(value):
    if value is not None and (not isinstance(value, list) or len(value) > 4 or any(not isinstance(n, str) or n not in TOOLS for n in value)):
        invalid('工具选择包含不支持的工具。')
    names = list(TOOLS) if value is None else list(dict.fromkeys(value))
    return [{'type': 'function', 'function': {'name': n, **TOOLS[n]}} for n in names]


def valid_id(value):
    return isinstance(value, str) and IDENTIFIER.fullmatch(value)


def messages_for(value, mode):
    if not isinstance(value, list) or not 1 <= len(value) <= 60:
        invalid('对话需要包含 1–60 条消息。')
    result, pending, seen, total, has_user = [], set(), set(), 0, False
    for message in value:
        if not isinstance(message, dict) or message.get('role') not in ('user', 'assistant', 'tool'):
            invalid('客户端不能设置 system 或 developer 消息。')
        role = message['role']
        content = message.get('content')
        if content is not None or role != 'assistant':
            content = string(content, 30000 if role == 'tool' else 20000, '消息内容')
        total += len(content or '')
        item = {'role': role, 'content': content}
        if role == 'tool':
            call_id = message.get('tool_call_id')
            if mode != 'agent' or not valid_id(call_id) or call_id not in pending:
                invalid('工具结果缺少对应的调用。')
            pending.remove(call_id)
            item['tool_call_id'] = call_id
        else:
            if pending:
                invalid('请先提交当前工具调用的全部结果。')
            if role == 'user':
                has_user = True
            elif 'tool_calls' in message:
                calls = message['tool_calls']
                if mode != 'agent' or not isinstance(calls, list) or not 1 <= len(calls) <= 4:
                    invalid('当前模式不接受工具调用记录。')
                item['tool_calls'] = []
                for call in calls:
                    if (not isinstance(call, dict) or call.get('type') != 'function' or not valid_id(call.get('id'))
                            or call['id'] in seen or not isinstance(call.get('function'), dict)
                            or not isinstance(call['function'].get('name'), str) or call['function']['name'] not in TOOLS):
                        invalid('工具调用记录不符合工作台约定。')
                    name, raw = call['function']['name'], call['function'].get('arguments')
                    tool_arguments(name, raw)
                    seen.add(call['id'])
                    pending.add(call['id'])
                    item['tool_calls'].append({'id': call['id'], 'type': 'function', 'function': {'name': name, 'arguments': raw}})
            elif content is None:
                invalid('助手消息内容不能为空。')
        result.append(item)
    if not has_user or pending or total > 160000:
        invalid('对话过长或工具调用结果尚未完整提交。')
    return result


def safe_context(value):
    if value is None:
        return {}
    if not isinstance(value, dict):
        invalid('项目上下文格式不正确。')
    result = {}
    fields = {
        'project': {'id': 600, 'name': 600, 'type': 600, 'brief': 6000, 'audience': 600, 'keywords': 600},
        'creative': {'domain': 40, 'style': 100, 'objectType': 100, 'brand': 150, 'prompt': 6000, 'culturalMotif': 1200, 'culturalSource': 2400, 'culturalRules': 3000, 'aspect': 50}}
    for section, limits in fields.items():
        if isinstance(value.get(section), dict):
            result[section] = {k: value[section][k][:limit] for k, limit in limits.items() if isinstance(value[section].get(k), str)}
    stage = value.get('stage')
    if type(stage) in (str, int, float):
        result['stage'] = str(stage)[:100]
    elif isinstance(stage, dict):
        result['stage'] = {k: str(stage.get(k) or '')[:limit] for k, limit in [('name', 100), ('output', 500)]}
    if isinstance(value.get('references'), list):
        limits = {'id': 100, 'title': 200, 'author': 150, 'source': 100, 'url': 2048, 'note': 1200}
        result['references'] = []
        for ref in value['references'][:30]:
            if isinstance(ref, dict):
                clean = {k: str(ref.get(k) or '')[:limit] for k, limit in limits.items()}
                clean['tags'] = [s[:80] for s in ref.get('tags', [])[:12] if isinstance(s, str)] if isinstance(ref.get('tags'), list) else []
                result['references'].append(clean)
    summary = value.get('taskSummary')
    if isinstance(summary, str):
        result['taskSummary'] = summary[:6000]
    elif isinstance(summary, list):
        result['taskSummary'] = [{k: str(task.get(k, ''))[:limit] for k, limit in [('title', 200), ('status', 30), ('stage', 30)]} for task in summary[:30] if isinstance(task, dict)]
    return result


def provider_call(conn, suffix, body, fetcher, cancel, image=False):
    target = conn['url'].rstrip('/') + '/' + suffix
    details = {'providerHost': urlsplit(conn['url']).hostname, 'endpoint': '/' + suffix}
    if conn['apiKey'] in details['providerHost']:
        details['providerHost'] = '[redacted]'
    try:
        r = fetcher(target, method='POST', headers={'Authorization': 'Bearer ' + conn['apiKey'], 'Content-Type': 'application/json', 'Accept': 'application/json'},
                    body=dumps(body).encode('utf-8'), limit=28 * MIB if image else 512 * 1024, timeout=180 if image else 90, cancel=cancel)
        if 300 <= r.status < 400:
            raise ApiError(502, 'provider_redirect_rejected', 'API 返回了重定向，请填写最终 HTTPS API 地址。', **details)
        if not 200 <= r.status < 300:
            details['providerStatus'] = r.status
            try:
                parsed = loads(r.data[:16 * 1024])
                error = parsed.get('error', parsed) if isinstance(parsed, dict) else {}
                code, param = error.get('code'), error.get('param')
                if isinstance(code, str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9_.:-]{0,79}', code) and conn['apiKey'] not in code:
                    details['providerCode'] = code
                if isinstance(param, str) and param in PARAMETERS:
                    details['parameter'] = param
            except (ValueError, AttributeError):
                pass
            code = details.get('providerCode')
            if r.status in (401, 403) or code in ('invalid_api_key', 'invalid_authentication', 'invalid_token', 'authentication_error', 'invalid_credentials'):
                raise ApiError(401, 'provider_auth_failed', 'API 服务拒绝了连接，请检查 Key、模型权限与服务地址。', **details)
            if r.status == 429 or code in ('insufficient_quota', 'rate_limit_exceeded'):
                raise ApiError(429, 'provider_rate_limited', 'API 额度不足或请求过于频繁，请检查账户额度后稍后重试。', **details)
            if r.status in (400, 404, 422):
                raise ApiError(400, 'provider_request_rejected', 'API 不支持当前模型、接口或参数，请核对模型名称及兼容性。', **details)
            raise ApiError(502, 'provider_unavailable', '模型服务暂时不可用，请稍后重试。', **details)
        try:
            data = loads(r.data)
        except (ValueError, RecursionError):
            raise ApiError(502, 'invalid_provider_response', 'API 返回了无法识别的数据。', **details)
        if not isinstance(data, dict) or data.get('error'):
            raise ApiError(502, 'invalid_provider_response', 'API 没有返回有效的模型结果。', **details)
        return data
    except ApiError:
        raise
    except Exception as error:
        cancel.check()
        if isinstance(error, TimeoutError):
            raise ApiError(504, 'provider_timeout', '模型服务响应超时，请稍后重试。', **details) from None
        raise ApiError(502, 'provider_connection_failed', '无法连接 API 服务。请检查 HTTPS 地址、证书与网络。', **details) from None


def chat_result(result, enabled):
    choices = result.get('choices')
    raw = choices[0].get('message') if isinstance(choices, list) and choices and isinstance(choices[0], dict) else None
    if not isinstance(raw, dict) or raw.get('content') is not None and not isinstance(raw['content'], str):
        raise ApiError(502, 'invalid_provider_response', '模型未返回可显示的对话结果。')
    content = raw.get('content') or ''
    if len(content) > 100000:
        raise ApiError(502, 'invalid_provider_response', '模型返回的文本过长，请缩小问题范围。')
    message = {'role': 'assistant', 'content': content}
    calls = raw.get('tool_calls')
    if calls is not None:
        if not isinstance(calls, list) or not 1 <= len(calls) <= 4:
            raise ApiError(502, 'invalid_provider_response', '模型返回的工具调用数量不符合约定。')
        seen = set()
        message['tool_calls'] = []
        for call in calls:
            if (not isinstance(call, dict) or call.get('type') != 'function' or not valid_id(call.get('id')) or call['id'] in seen
                    or not isinstance(call.get('function'), dict) or call['function'].get('name') not in enabled):
                raise ApiError(502, 'invalid_provider_response', '模型请求了未启用的工作台工具。')
            name, raw_args = call['function']['name'], call['function'].get('arguments')
            tool_arguments(name, raw_args, True)
            seen.add(call['id'])
            message['tool_calls'].append({'id': call['id'], 'type': 'function', 'function': {'name': name, 'arguments': raw_args}})
    if not content and not calls:
        raise ApiError(502, 'empty_provider_response', '模型没有返回内容，请换一种描述重试。')
    output = {'message': message}
    if isinstance(result.get('model'), str):
        output['model'] = result['model'][:160]
    if isinstance(result.get('usage'), dict):
        output['usage'] = {k: result['usage'][k] for k in ('prompt_tokens', 'completion_tokens', 'total_tokens') if type(result['usage'].get(k)) is int and 0 <= result['usage'][k] <= 2**53 - 1}
    return output


def image_mime(data):
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if data.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if data.startswith(b'RIFF') and data[8:12] == b'WEBP':
        return 'image/webp'
    return None


def image_result(result, key, fetcher, cancel):
    data = result.get('data')
    raw = data[0] if isinstance(data, list) and data else None
    if not isinstance(raw, dict):
        raise ApiError(502, 'invalid_image_response', '图像服务没有返回图片。')
    extra = {'revisedPrompt': raw['revised_prompt'][:10000]} if isinstance(raw.get('revised_prompt'), str) else {}
    if isinstance(raw.get('b64_json'), str):
        encoded = raw['b64_json']
        if not encoded or len(encoded) > 24 * MIB or len(encoded) % 4:
            raise ApiError(502, 'invalid_image_response', '图像服务返回的编码无效。')
        try:
            data = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error):
            raise ApiError(502, 'invalid_image_response', '图像服务返回的编码无效。') from None
        mime = image_mime(data)
    elif isinstance(raw.get('url'), str):
        try:
            url = public_url(raw['url'], image=True)
        except ApiError:
            raise ApiError(502, 'invalid_image_response', '图像服务返回的图片地址不安全。') from None
        if key in url:
            raise ApiError(502, 'invalid_image_response', '图像地址包含不应公开的凭据。')
        try:
            r = fetcher(url, headers={'Accept': 'image/png,image/jpeg,image/webp'}, limit=18 * MIB, timeout=45, cancel=cancel)
        except ApiError:
            raise
        except Exception:
            cancel.check()
            raise ApiError(502, 'image_download_failed', '图片已生成，但暂时无法下载。') from None
        if not 200 <= r.status < 300:
            raise ApiError(502, 'image_download_failed', '图片下载地址不可用或返回了重定向。')
        mime = image_mime(r.data)
        if not mime or mime != r.headers.get('content-type', '').split(';')[0].strip().lower():
            raise ApiError(502, 'invalid_image_response', '图片内容与声明格式不一致。')
        encoded = base64.b64encode(r.data).decode('ascii')
    else:
        raise ApiError(502, 'invalid_image_response', '图像服务没有返回有效的图片结果。')
    if not mime:
        raise ApiError(502, 'invalid_image_response', '图像服务未返回支持的 PNG、JPG 或 WebP 图像。')
    return {'image': f'data:{mime};base64,{encoded}', 'mimeType': mime, **extra}


def agent_api(payload, kind, fetcher=https_request, cancel=None):
    cancel = cancel or Cancellation()
    conn = connection(payload.get('connection'), kind)
    if kind == 'images':
        prompt = string(payload.get('prompt'), 10000, '生图提示词', 1).strip()
        if not prompt:
            invalid('请填写生图提示词。')
        size, quality = payload.get('size') or '1024x1024', payload.get('quality') or 'medium'
        if size not in ('1024x1024', '1536x1024', '1024x1536') or quality not in ('low', 'medium', 'high'):
            invalid('图像尺寸或质量不受支持。')
        for k in ('style', 'objectType'):
            if k in payload:
                string(payload[k], 100, '设计风格或品类')
        data = provider_call(conn, 'images/generations', {'model': conn['model'], 'prompt': prompt, 'n': 1, 'size': size, 'quality': quality}, fetcher, cancel, True)
        return reply(image_result(data, conn['apiKey'], fetcher, cancel))
    mode = 'chat' if kind == 'test' else payload.get('mode') or 'design'
    if mode not in ('chat', 'design', 'voice', 'agent'):
        invalid('对话模式不受支持。')
    tools = tools_for(payload.get('allowedTools')) if mode == 'agent' else []
    messages = [{'role': 'user', 'content': 'Reply with OK only.'}] if kind == 'test' else messages_for(payload.get('messages'), mode)
    context = {} if mode == 'chat' else safe_context(payload.get('context'))
    prompt = PROTOCOL['prompts'][mode].replace('<project-data>\n{}\n</project-data>', '<project-data>\n' + dumps(context) + '\n</project-data>')
    new_tokens = bool(re.match(r'^gpt-(5|6)|^o[134](-|$)', conn['model'], re.I))
    body = {'model': conn['model'], 'messages': [{'role': 'system', 'content': prompt}] + messages, 'stream': False,
            'max_completion_tokens' if new_tokens else 'max_tokens': (128 if new_tokens else 32) if kind == 'test' else 2400}
    if tools:
        body.update(tools=tools, tool_choice='auto')
    data = provider_call(conn, 'chat/completions', body, fetcher, cancel)
    if kind == 'test':
        choices = data.get('choices')
        raw = choices[0].get('message') if isinstance(choices, list) and choices and isinstance(choices[0], dict) else None
        if not isinstance(raw, dict) or (raw.get('content') is not None and not isinstance(raw['content'], str)) or (raw.get('role') != 'assistant' and 'content' not in raw):
            raise ApiError(502, 'invalid_provider_response', '服务已响应，但没有返回有效的 Chat Completions 数据。')
        model = data.get('model')
        output = {'ok': True, 'model': model[:160] if isinstance(model, str) and conn['apiKey'] not in model else conn['model']}
        if not (raw.get('content') or '').strip():
            output['warning'] = '模型接口已响应，但没有返回测试文本；连接可用，请在实际对话中确认输出。'
        return reply(output)
    output = chat_result(data, [t['function']['name'] for t in tools])
    output['model'] = output.get('model') or conn['model']
    return reply(output)


def asset_url(value):
    if not isinstance(value, str):
        return None
    try:
        url = public_url(value, image=True)
        host = urlsplit(url).hostname
        return url if host == 'assets.meshy.ai' or host.endswith('.meshy.ai') else None
    except ApiError:
        return None


def model_api(payload, fetcher=https_request, cancel=None):
    cancel = cancel or Cancellation()
    action, key = payload.get('action'), payload.get('apiKey')
    if action not in ('create', 'status', 'asset'):
        invalid('请选择有效的三维操作。')
    if not isinstance(key, str) or not 8 <= len(key) <= 4096 or not re.fullmatch(r'[!-~]+', key):
        invalid('请填写有效的 Meshy API Key。')

    def upstream(path, body=None):
        try:
            r = fetcher('https://api.meshy.ai/openapi/v2/' + path, method='POST' if body else 'GET',
                        headers={'Authorization': 'Bearer ' + key, **({'Content-Type': 'application/json'} if body else {})},
                        body=dumps(body).encode('utf-8') if body else None, limit=MIB, timeout=45, cancel=cancel)
        except ApiError:
            raise
        except Exception:
            cancel.check()
            raise ApiError(502, 'model_connection_failed', '暂时无法连接 Meshy，请稍后查询任务。') from None
        if not 200 <= r.status < 300:
            raise ApiError(r.status if r.status in (401, 403, 429) else 502, 'model_provider_failed', 'Meshy Key 或权限未通过，请核对账号配置。' if r.status in (401, 403) else 'Meshy 未接受本次请求，请检查图片、额度和服务状态。')
        try:
            return loads(r.data)
        except (ValueError, RecursionError):
            raise ApiError(502, 'invalid_model_response', '三维服务返回的数据无法读取。') from None

    if action == 'create':
        if payload.get('consent') is not True:
            invalid('请先确认照片发送和账号计费。')
        images = payload.get('images')
        if not isinstance(images, list) or not 1 <= len(images) <= 4 or any(not isinstance(v, str) or len(v) > 1800000 or not re.fullmatch(r'data:image/(png|jpeg|webp);base64,[a-z0-9+/=]+', v, re.I) for v in images):
            invalid('请提供 1–4 张有效的采集图片。')
        multi = len(images) > 1
        body = {'ai_model': 'meshy-7.5' if multi else 'meshy-t2.5', 'target_polycount': 15000, 'should_texture': True, 'texture_model': 'meshy-7', 'enable_pbr': True, 'target_formats': ['glb', 'obj']}
        body.update({'should_remesh': True, 'image_urls': images} if multi else {'image_url': images[0]})
        task = upstream('multi-image-to-3d' if multi else 'image-to-3d', body)
    else:
        task_id = payload.get('taskId')
        if not valid_id(task_id):
            invalid('任务编号不正确。')
        task = upstream('tasks/' + task_id)
    if not isinstance(task, dict) or not isinstance(task.get('id'), str) or task.get('status') not in ('PENDING', 'IN_PROGRESS', 'SUCCEEDED', 'FAILED', 'CANCELED'):
        raise ApiError(502, 'invalid_model_response', '三维服务未返回有效任务。')
    output = task.get('output') if isinstance(task.get('output'), dict) else {}
    models = output.get('model_urls') if isinstance(output.get('model_urls'), dict) else {}
    model = asset_url(models.get('glb'))
    if action == 'asset':
        if task['status'] != 'SUCCEEDED' or not model:
            raise ApiError(409, 'model_not_ready', '模型尚未生成完成，或下载地址已过期。')
        try:
            r = fetcher(model, limit=24 * MIB, timeout=45, cancel=cancel)
        except ApiError:
            raise
        except Exception:
            cancel.check()
            raise ApiError(502, 'model_download_failed', '模型文件下载未完成，请重新查询任务。') from None
        if not 200 <= r.status < 300 or len(r.data) < 12 or r.data[:4] != b'glTF':
            raise ApiError(502, 'invalid_model_response', '三维服务未返回有效 GLB 文件。')
        return Result(200, r.data, {'Content-Type': 'model/gltf-binary'})
    try:
        progress = float(task.get('progress') or 0)
    except (ValueError, TypeError):
        progress = 0
    credits = task.get('consumed_credits')
    data = {'id': task['id'], 'status': task['status'], 'progress': max(0, min(100, progress)) if math.isfinite(progress) else 0,
            'modelAvailable': bool(model), 'thumbnail': asset_url(output.get('thumbnail_url')),
            'credits': credits if type(credits) in (int, float) and math.isfinite(credits) else None}
    if task['status'] == 'FAILED':
        data['message'] = '三维服务未能完成此任务，请检查原图后再生成。'
    return reply(data)
