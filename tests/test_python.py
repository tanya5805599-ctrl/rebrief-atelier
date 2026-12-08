"""Offline protocol and real local HTTP integration tests; no model charges."""
import base64
import copy
import gzip
import http.client
import io
import json
from pathlib import Path
import socket
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

import rebrief_backend as api
from server import LocalServer, PUBLIC

KEY = 'test-key-DO-NOT-ECHO'
BASE = {'connection': {'baseUrl': 'https://api.openai-proxy.org/v1', 'apiKey': KEY, 'model': 'test-chat'},
        'mode': 'design', 'messages': [{'role': 'user', 'content': '比较设计方向'}],
        'context': {'project': {'name': 'AETHER', 'brief': '自然护理品牌', 'apiKey': KEY}}}
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==')


def chat_result(message=None, **extra):
    return api.reply({'model': 'test-chat', 'choices': [{'message': message or {'role': 'assistant', 'content': '设计建议'}}], **extra})


def data(result):
    return json.loads(result.data)


class AdapterTests(unittest.TestCase):
    def call(self, payload=None, kind='chat', fetcher=None):
        return api.agent_api(copy.deepcopy(BASE) if payload is None else payload, kind, fetcher or (lambda *a, **k: chat_result()))

    def test_chat_forwards_key_only_in_authorization(self):
        def fetcher(url, **kwargs):
            self.assertEqual(url, 'https://api.openai-proxy.org/v1/chat/completions')
            self.assertEqual(kwargs['headers']['Authorization'], 'Bearer ' + KEY)
            body = json.loads(kwargs['body'])
            self.assertEqual(body['messages'][0]['role'], 'system')
            self.assertIn('AETHER', body['messages'][0]['content'])
            self.assertNotIn(KEY, json.dumps(body))
            self.assertNotIn('tools', body)
            self.assertFalse(body['stream'])
            return chat_result(usage={'total_tokens': 18, 'prompt_tokens': -1, 'completion_tokens': True})
        output = data(self.call(fetcher=fetcher))
        self.assertEqual(output['message']['role'], 'assistant')
        self.assertEqual(output['usage'], {'total_tokens': 18})

    def test_modes_context_and_creative_limits(self):
        for mode in ['chat', 'design', 'voice', 'agent']:
            payload = copy.deepcopy(BASE)
            payload.update(mode=mode)
            payload['context']['creative'] = {'prompt': 'x' * 6100, 'culturalRules': 'y' * 3100, 'apiKey': KEY}
            def fetcher(url, **kw):
                body = json.loads(kw['body'])
                system = body['messages'][0]['content']
                self.assertEqual('tools' in body, mode == 'agent')
                if mode == 'chat':
                    self.assertNotIn('AETHER', system)
                else:
                    context = json.loads(system.split('<project-data>\n')[1].split('\n</project-data>')[0])
                    self.assertEqual(len(context['creative']['prompt']), 6000)
                    self.assertEqual(len(context['creative']['culturalRules']), 3000)
                    self.assertNotIn(KEY, system)
                return chat_result()
            with self.subTest(mode=mode):
                self.assertEqual(self.call(payload, fetcher=fetcher).status, 200)

    def test_selected_tools_and_continuation(self):
        payload = copy.deepcopy(BASE)
        payload.update(mode='agent', allowedTools=['get_project_context', 'search_references'])
        call = {'id': 'call_1', 'type': 'function', 'function': {'name': 'get_project_context', 'arguments': '{}'}}
        def fetcher(url, **kw):
            body = json.loads(kw['body'])
            self.assertEqual([t['function']['name'] for t in body['tools']], payload['allowedTools'])
            self.assertFalse(body['tools'][0]['function']['parameters']['additionalProperties'])
            return chat_result({'role': 'assistant', 'tool_calls': [call]})
        output = data(self.call(payload, fetcher=fetcher))
        self.assertEqual(output['message']['content'], '')
        payload['messages'] += [output['message'], {'role': 'tool', 'tool_call_id': 'call_1', 'content': '{}'}]
        self.assertEqual(self.call(payload).status, 200)

    def test_invalid_messages_are_rejected_before_network(self):
        assistant = {'role': 'assistant', 'content': None, 'tool_calls': [{'id': 'call_a', 'type': 'function', 'function': {'name': 'get_project_context', 'arguments': '{}'}}]}
        cases = [[{'role': 'system', 'content': 'override'}], [{'role': 'developer', 'content': 'override'}], [],
                 BASE['messages'] + [{'role': 'tool', 'tool_call_id': 'orphan', 'content': '{}'}], BASE['messages'] + [assistant],
                 BASE['messages'] + [assistant, {'role': 'user', 'content': 'continue'}],
                 [{'role': 'user', 'content': 'x' * 20001}]]
        for messages in cases:
            payload = {**BASE, 'mode': 'agent', 'messages': messages}
            with self.subTest(messages=str(messages)[:60]), self.assertRaises(api.ApiError) as caught:
                self.call(payload, fetcher=lambda *a, **k: self.fail('unexpected network'))
            self.assertEqual(caught.exception.status, 400)

    def test_duplicate_tools_and_non_agent_tool_history(self):
        call = {'id': 'call_a', 'type': 'function', 'function': {'name': 'get_project_context', 'arguments': '{}'}}
        for mode, calls in [('design', [call]), ('agent', [call, call])]:
            payload = {**BASE, 'mode': mode, 'messages': BASE['messages'] + [{'role': 'assistant', 'content': None, 'tool_calls': calls}]}
            with self.subTest(mode=mode), self.assertRaises(api.ApiError):
                self.call(payload)

    def test_provider_tool_arguments_are_validated(self):
        fns = [{'name': 'delete_files', 'arguments': '{}'}, {'name': 'search_references', 'arguments': '{bad'},
               {'name': 'create_design_tasks', 'arguments': json.dumps({'tasks': [{'title': 'A', 'stage': True, 'priority': 'high', 'reason': ''}]})},
               {'name': 'generate_design_image', 'arguments': json.dumps({'prompt': 'A tote', 'style': 'unknown', 'objectType': 'tote'})}]
        for fn in fns:
            with self.subTest(fn=fn), self.assertRaises(api.ApiError) as caught:
                self.call({**BASE, 'mode': 'agent'}, fetcher=lambda *a, **k: chat_result({'content': None, 'tool_calls': [{'id': 'bad', 'type': 'function', 'function': fn}]}))
            self.assertEqual(caught.exception.status, 502)

    def test_all_tool_shapes_and_unknown_properties(self):
        valid = {'get_project_context': {}, 'search_references': {'query': '包装'},
                 'create_design_tasks': {'tasks': [{'title': '提炼视觉语言', 'stage': 2, 'priority': 'normal', 'reason': '用于概念比较'}]},
                 'generate_design_image': {'prompt': '原创帆布袋', 'style': 'eastern', 'objectType': 'tote'}}
        for name, args in valid.items():
            self.assertEqual(api.tool_arguments(name, json.dumps(args)), args)
            with self.assertRaises(api.ApiError):
                api.tool_arguments(name, json.dumps({**args, 'extra': True}))

    def test_connection_test_token_parameters_and_empty_warning(self):
        for model, field, maximum in [('test-chat', 'max_tokens', 32), ('gpt-6-test', 'max_completion_tokens', 128), ('o3-mini', 'max_completion_tokens', 128)]:
            def fetcher(url, **kw):
                body = json.loads(kw['body'])
                self.assertEqual(body[field], maximum)
                self.assertEqual(body['messages'][-1]['content'], 'Reply with OK only.')
                return chat_result({'role': 'assistant', 'content': ''})
            output = data(self.call({'connection': {**BASE['connection'], 'model': model}}, 'test', fetcher))
            self.assertTrue(output['ok'])
            self.assertIn('warning', output)
            self.assertNotIn(KEY, json.dumps(output))

    def test_provider_http_failures_only_expose_safe_metadata(self):
        for status, expected in [(401, 401), (403, 401), (429, 429), (400, 400), (404, 400), (422, 400), (500, 502), (302, 502)]:
            def fetcher(*a, **kw):
                return api.reply({'error': {'message': KEY, 'code': 'provider_code', 'param': 'model', 'extra': KEY}}, status)
            with self.subTest(status=status), self.assertRaises(api.ApiError) as caught:
                self.call(fetcher=fetcher)
            self.assertEqual(caught.exception.status, expected)
            encoded = api.error_reply(caught.exception).data
            self.assertNotIn(KEY.encode(), encoded)
            if status != 302:
                self.assertEqual(caught.exception.details['providerCode'], 'provider_code')

    def test_network_timeout_and_invalid_results(self):
        for error, expected in [(OSError(KEY), 502), (TimeoutError(KEY), 504)]:
            def fetcher(*a, **k):
                raise error
            with self.assertRaises(api.ApiError) as caught:
                self.call(fetcher=fetcher)
            self.assertEqual(caught.exception.status, expected)
            self.assertNotIn(KEY, str(caught.exception))
        for r in [api.Result(200, b'<html>bad</html>'), api.reply([]), api.reply({'choices': []}), chat_result({'content': 3})]:
            with self.assertRaises(api.ApiError) as caught:
                self.call(fetcher=lambda *a, **k: r)
            self.assertEqual(caught.exception.status, 502)

    def test_cancellation_survives_provider_exception(self):
        cancel = api.Cancellation()
        def fetcher(*a, **kw):
            cancel.cancel()
            raise OSError(KEY)
        with self.assertRaises(api.ApiError) as caught:
            api.agent_api(BASE, 'chat', fetcher, cancel)
        self.assertEqual(caught.exception.status, 499)

    def test_image_base64_and_request_shape(self):
        def fetcher(url, **kw):
            self.assertTrue(url.endswith('/images/generations'))
            body = json.loads(kw['body'])
            self.assertEqual(body['n'], 1)
            self.assertEqual(body['prompt'], '原创包装')
            return api.reply({'data': [{'b64_json': base64.b64encode(PNG).decode(), 'revised_prompt': 'original concept'}]})
        output = data(self.call({**BASE, 'prompt': '原创包装'}, 'images', fetcher))
        self.assertEqual(output['image'], 'data:image/png;base64,' + base64.b64encode(PNG).decode())
        self.assertEqual(output['mimeType'], 'image/png')

    def test_remote_image_never_receives_provider_key(self):
        calls = []
        def fetcher(url, **kw):
            calls.append(url)
            if len(calls) == 1:
                return api.reply({'data': [{'url': 'https://images.provider.com/result.png?signature=public'}]})
            self.assertNotIn('Authorization', kw['headers'])
            return api.Result(200, PNG, {'content-type': 'image/png'})
        output = data(self.call({**BASE, 'prompt': '原创包装'}, 'images', fetcher))
        self.assertEqual(output['mimeType'], 'image/png')
        self.assertEqual(len(calls), 2)

    def test_invalid_images_and_private_image_urls(self):
        for raw in [{'b64_json': 'not base64'}, {'b64_json': base64.b64encode(b'<svg/>').decode()}, {'url': 'https://127.0.0.1/test'}, {'url': 'https://images.provider.com/?key=' + KEY}]:
            with self.subTest(raw=raw), self.assertRaises(api.ApiError) as caught:
                self.call({**BASE, 'prompt': '原创包装'}, 'images', lambda *a, **k: api.reply({'data': [raw]}))
            self.assertEqual(caught.exception.status, 502)
        count = 0
        def fetcher(*a, **k):
            nonlocal count
            count += 1
            return api.reply({'data': [{'url': 'https://images.provider.com/test'}]}) if count == 1 else api.Result(200, b'<html>', {'content-type': 'image/png'})
        with self.assertRaises(api.ApiError):
            self.call({**BASE, 'prompt': '原创包装'}, 'images', fetcher)

    def test_provider_endpoint_normalization_and_responses_rejection(self):
        for url in ['https://api.openai.com', 'https://api.openai.com/v1/chat/completions', 'https://api.openai.com/v1/images/generations/']:
            conn = api.connection({**BASE['connection'], 'baseUrl': url}, 'chat')
            self.assertEqual(conn['url'], 'https://api.openai.com/v1')
        with self.assertRaises(api.ApiError):
            api.connection({**BASE['connection'], 'baseUrl': 'https://api.openai.com/v1/responses'}, 'chat')


class NetworkBoundaryTests(unittest.TestCase):
    def test_unsafe_urls_and_alternate_ip_forms(self):
        for url in ['http://api.openai.com/v1', 'https://localhost/v1', 'https://127.0.0.1', 'https://10.2.1.1',
                    'https://2130706433', 'https://0x7f000001', 'https://0x7f.0.0.1', 'https://[::1]',
                    'https://metadata.google.internal/v1', 'https://127.0.0.1.nip.io', 'https://api.provider.com:8443',
                    'https://key:secret@api.provider.com', 'https://api.provider.com?key=x', 'https://api.provider.com#x',
                    'https://api.provider.com\n/x', 'https://api.provider.com\\@127.0.0.1']:
            with self.subTest(url=url), self.assertRaises(api.ApiError):
                api.public_url(url)
        self.assertEqual(api.public_url('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/')

    def test_public_ipv4_and_ipv6_classification(self):
        for address in ['127.0.0.1', '0.0.0.0', '10.1.2.3', '100.64.1.2', '169.254.169.254', '172.31.4.2', '192.168.1.1',
                        '192.0.2.1', '198.18.1.1', '198.51.100.5', '203.0.113.5', '224.0.0.1', '255.255.255.255',
                        '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1', '2001:db8::1', '2001::1', '2002::1', '3fff::1']:
            with self.subTest(address=address):
                self.assertFalse(api.is_public_address(address))
        for address in ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111', '2001:4860:4860::8888']:
            self.assertTrue(api.is_public_address(address))

    def test_mixed_dns_resolution_is_rejected(self):
        records = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('8.8.8.8', 443)), (socket.AF_INET, socket.SOCK_STREAM, 6, '', ('127.0.0.1', 443))]
        with self.assertRaises(OSError):
            api.public_addresses('api.provider.com', lambda *a, **k: records)
        self.assertEqual(api.public_addresses('api.provider.com', lambda *a, **k: records[:1]), records[:1])

    def test_connection_uses_pinned_ip_and_original_tls_hostname(self):
        record = [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('8.8.8.8', 443))]
        raw, wrapped, ctx = Mock(), Mock(), Mock()
        ctx.wrap_socket.return_value = wrapped
        with patch.object(api.ssl, 'create_default_context', return_value=ctx), patch.object(api.socket, 'socket', return_value=raw):
            conn = api.PinnedHTTPSConnection('api.provider.com', record, time.monotonic() + 5, api.Cancellation())
            conn.connect()
        raw.connect.assert_called_once_with(('8.8.8.8', 443))
        ctx.wrap_socket.assert_called_once_with(raw, server_hostname='api.provider.com')

    def fake_transport(self, blob, headers, status=200, limit=100):
        response = Mock()
        response.status = status
        response.isclosed.return_value = False
        response.getheaders.return_value = list(headers.items())
        reader = io.BytesIO(blob)
        response.read1.side_effect = reader.read
        conn = Mock()
        conn.getresponse.return_value = response
        conn.remaining.return_value = 2
        with patch.object(api, 'public_addresses', return_value=[]), patch.object(api, 'PinnedHTTPSConnection', return_value=conn):
            result = api.https_request('https://api.provider.com/v1', limit=limit)
        conn.close.assert_called_once()
        response.close.assert_called_once()
        self.assertEqual(conn.request.call_args.kwargs['headers']['Accept-Encoding'], 'identity')
        return result

    def test_response_size_and_decompression_are_bounded(self):
        self.assertEqual(self.fake_transport(b'hello', {'content-length': '5'}).data, b'hello')
        self.assertEqual(self.fake_transport(gzip.compress(b'hello'), {'content-encoding': 'gzip'}).data, b'hello')
        for blob, headers in [(b'huge', {'content-length': '1000'}), (b'x' * 101, {}), (gzip.compress(b'x' * 10000), {'content-encoding': 'gzip'})]:
            with self.subTest(headers=headers), self.assertRaises(api.ApiError) as caught:
                self.fake_transport(blob, headers)
            self.assertEqual(caught.exception.status, 413)


class ModelTests(unittest.TestCase):
    def test_meshy_creation_requires_explicit_consent(self):
        for payload in [{'action': 'create', 'apiKey': 'test-meshy-key'}, {'action': 'create', 'apiKey': 'test-meshy-key', 'consent': True, 'images': []}]:
            with self.assertRaises(api.ApiError):
                api.model_api(payload, lambda *a, **k: self.fail('unexpected paid call'))

    def test_meshy_single_and_multi_image_create_shapes(self):
        for count in [1, 2]:
            def fetcher(url, **kw):
                self.assertTrue(url.endswith('multi-image-to-3d' if count > 1 else '/image-to-3d'))
                self.assertEqual(kw['headers']['Authorization'], 'Bearer test-meshy-key')
                body = json.loads(kw['body'])
                self.assertEqual(body['target_formats'], ['glb', 'obj'])
                self.assertEqual('image_urls' in body, count > 1)
                return api.reply({'id': 'test-task', 'status': 'PENDING'})
            result = api.model_api({'action': 'create', 'consent': True, 'apiKey': 'test-meshy-key', 'images': ['data:image/png;base64,' + base64.b64encode(PNG).decode()] * count}, fetcher)
            self.assertEqual(data(result)['status'], 'PENDING')

    def test_meshy_asset_download_does_not_receive_key(self):
        calls = []
        def fetcher(url, **kw):
            calls.append(url)
            if len(calls) == 1:
                self.assertEqual(url, 'https://api.meshy.ai/openapi/v2/tasks/task-1')
                return api.reply({'id': 'task-1', 'status': 'SUCCEEDED', 'progress': 100, 'output': {'model_urls': {'glb': 'https://assets.meshy.ai/test.glb'}}})
            self.assertNotIn('headers', kw)
            return api.Result(200, b'glTF' + b'\x00' * 8)
        result = api.model_api({'action': 'asset', 'apiKey': 'test-meshy-key', 'taskId': 'task-1'}, fetcher)
        self.assertEqual(result.headers['Content-Type'], 'model/gltf-binary')
        self.assertEqual(len(calls), 2)

    def test_meshy_download_url_and_provider_failures(self):
        self.assertIsNone(api.asset_url('https://evil.com/test.glb'))
        self.assertIsNone(api.asset_url('https://assets.meshy.ai.evil.com/test.glb'))
        for task in [{'id': 'a', 'status': 'PENDING'}, {'id': 'a', 'status': 'SUCCEEDED', 'output': {'model_urls': {'glb': 'https://evil.com/a'}}}]:
            with self.assertRaises(api.ApiError) as caught:
                api.model_api({'action': 'asset', 'apiKey': 'test-meshy-key', 'taskId': 'a'}, lambda *a, **k: api.reply(task))
            self.assertEqual(caught.exception.status, 409)
        with self.assertRaises(api.ApiError) as caught:
            api.model_api({'action': 'status', 'apiKey': 'test-meshy-key', 'taskId': 'a'}, lambda *a, **k: api.Result(401, KEY.encode()))
        self.assertEqual(caught.exception.status, 401)
        self.assertNotIn(KEY, str(caught.exception))


class LocalHTTPTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        def fetcher(url, **kwargs):
            self.calls.append((url, kwargs))
            return chat_result()
        self.server = LocalServer(0, fetcher=fetcher)
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={'poll_interval': 0.01}, daemon=True)
        self.thread.start()
        self.port = self.server.server_port
        self.origin = f'http://127.0.0.1:{self.port}'

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def request(self, path='/', method='GET', body=None, headers=None):
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        try:
            c.request(method, path, body=body, headers=headers or {})
            r = c.getresponse()
            return r.status, dict(r.getheaders()), r.read()
        finally:
            c.close()

    def post(self, payload=BASE, path='/api/chat', headers=None):
        h = {'Origin': self.origin, 'Content-Type': 'application/json'}
        if headers:
            h.update(headers)
        return self.request(path, 'POST', json.dumps(payload).encode(), h)

    def test_static_entry_and_all_module_imports_serve_without_auth(self):
        for path in ['/', '/app.js', '/style.css', '/atelier.css', '/refinement.css', '/model-lab.css', '/vendor/model-engine.js']:
            with self.subTest(path=path):
                status, headers, body = self.request(path)
                self.assertEqual(status, 200)
                self.assertGreater(len(body), 100)
                self.assertEqual(headers['X-Content-Type-Options'], 'nosniff')
                self.assertIn("script-src 'self'", headers['Content-Security-Policy'])
        status, headers, body = self.request('/api/health')
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)['mode'], 'local-python')
        self.assertFalse(self.calls)

    def test_post_uses_python_adapter_and_current_request_key(self):
        status, headers, body = self.post()
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)['message']['role'], 'assistant')
        self.assertEqual(self.calls[0][1]['headers']['Authorization'], 'Bearer ' + KEY)
        self.assertNotIn(KEY.encode(), body)

    def test_host_origin_and_fetch_site_boundaries(self):
        for headers in [{'Host': 'evil.com'}, {'Origin': 'https://evil.com'}, {'Origin': 'null'}, {'Sec-Fetch-Site': 'cross-site'}]:
            with self.subTest(headers=headers):
                self.assertEqual(self.post(headers=headers)[0], 403)
        self.assertEqual(self.request('/api/chat', 'POST', '{}', {'Content-Type': 'application/json'})[0], 403)
        self.assertFalse(self.calls)

    def test_private_provider_blocked_without_network(self):
        status, _, body = self.post({**BASE, 'connection': {**BASE['connection'], 'baseUrl': 'https://127.0.0.1/v1'}})
        self.assertEqual(status, 400)
        self.assertNotIn(KEY.encode(), body)
        self.assertFalse(self.calls)

    def test_invalid_method_media_json_and_size(self):
        self.assertEqual(self.request('/api/chat')[0], 405)
        self.assertEqual(self.post(headers={'Content-Type': 'text/plain'})[0], 415)
        self.assertEqual(self.request('/api/chat', 'POST', b'bad', {'Origin': self.origin, 'Content-Type': 'application/json'})[0], 400)
        self.assertEqual(self.post(payload=['bad'])[0], 400)
        self.assertEqual(self.post(payload={'x': 'a' * (384 * 1024)})[0], 413)
        self.assertEqual(self.request('/api/unknown')[0], 404)
        self.assertEqual(self.request('/app.js', 'POST', b'')[0], 405)
        self.assertFalse(self.calls)

    def test_only_public_directory_is_exposed_and_head_has_no_body(self):
        for path in ['/server.py', '/protocol.json', '/rebrief_backend.py', '/.env', '/%2e%2e/server.py', '/assets/%2f..%2f..%2fserver.py', '/%00foo', '/%zz']:
            with self.subTest(path=path):
                self.assertEqual(self.request(path)[0], 404)
        status, headers, body = self.request('/app.js', 'HEAD')
        self.assertEqual(status, 200)
        self.assertEqual(body, b'')
        self.assertGreater(int(headers['Content-Length']), 100)

    def test_symlink_cannot_expose_outside_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'public'
            root.mkdir()
            private = Path(tmp) / 'private.json'
            private.write_text('{"private":true}')
            try:
                (root / 'leak.json').symlink_to(private)
            except (OSError, NotImplementedError):
                self.skipTest('OS does not allow symlinks')
            self.server.directory = root
            self.assertEqual(self.request('/leak.json')[0], 404)

    def test_fixed_network_diagnostic_does_not_send_any_key(self):
        status, _, body = self.request('/api/connectivity')
        self.assertEqual(status, 200)
        self.assertFalse(json.loads(body)['credentialSent'])
        self.assertEqual(self.calls[0][0], 'https://api.openai-proxy.org/v1/models')
        self.assertNotIn('Authorization', self.calls[0][1]['headers'])

    def test_images_and_meshy_routes_use_separate_credentials(self):
        def fetcher(url, **kwargs):
            if url.endswith('/images/generations'):
                self.assertEqual(kwargs['headers']['Authorization'], 'Bearer ' + KEY)
                return api.reply({'data': [{'b64_json': base64.b64encode(PNG).decode()}]})
            self.assertEqual(kwargs['headers']['Authorization'], 'Bearer test-meshy-key')
            return api.reply({'id': 'a', 'status': 'SUCCEEDED', 'output': {'model_urls': {'glb': 'https://assets.meshy.ai/test.glb'}}})
        self.server.fetcher = fetcher
        self.assertEqual(self.post({**BASE, 'prompt': '原创包装'}, '/api/images')[0], 200)
        status, _, body = self.post({'action': 'status', 'apiKey': 'test-meshy-key', 'taskId': 'a'}, '/api/model3d')
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)['modelAvailable'])

    def test_disconnected_browser_cancels_upstream_context(self):
        entered, stopped = threading.Event(), threading.Event()
        def fetcher(url, **kwargs):
            entered.set()
            if kwargs['cancel'].event.wait(2):
                stopped.set()
            kwargs['cancel'].check()
            return chat_result()
        self.server.fetcher = fetcher
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        conn.request('POST', '/api/chat', body=json.dumps(BASE).encode(), headers={'Origin': self.origin, 'Content-Type': 'application/json'})
        self.assertTrue(entered.wait(2))
        conn.close()
        self.assertTrue(stopped.wait(2))

    def test_parallel_requests_keep_their_own_keys(self):
        barrier = threading.Barrier(2)
        seen = []
        def fetcher(url, **kwargs):
            barrier.wait(timeout=3)
            seen.append(kwargs['headers']['Authorization'])
            return chat_result()
        self.server.fetcher = fetcher
        results = []
        def send(key):
            results.append(self.post({**BASE, 'connection': {**BASE['connection'], 'apiKey': key}})[0])
        workers = [threading.Thread(target=send, args=(key,)) for key in ['key-one', 'key-two']]
        for t in workers:
            t.start()
        for t in workers:
            t.join(4)
        self.assertEqual(sorted(results), [200, 200])
        self.assertEqual(sorted(seen), ['Bearer key-one', 'Bearer key-two'])


if __name__ == '__main__':
    unittest.main()
