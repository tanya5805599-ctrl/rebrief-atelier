#!/usr/bin/env python3
"""Rebrief Atelier: local Python server. Run: python3 server.py --open"""
from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import re
import select
import signal
import socket
import sys
import threading
import time
from urllib.parse import unquote, urlsplit
import webbrowser

from rebrief_backend import ApiError, Cancellation, Result, agent_api, error_reply, https_request, loads, model_api, reply
from knowledge_rag import embedding_status
from revision_api import revision_api

PUBLIC = Path(__file__).resolve().parent / 'public'
MIMES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
         '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.svg': 'image/svg+xml',
         '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary'}
HEADERS = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
           'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"}


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 16

    def __init__(self, port=8502, directory=PUBLIC, fetcher=https_request):
        self.directory = Path(directory).resolve()
        self.fetcher = fetcher
        self.api_slots = threading.BoundedSemaphore(12)
        super().__init__(('127.0.0.1', port), Handler)


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    server_version = 'RebriefPython/1.0'
    sys_version = ''
    timeout = 20

    def log_message(self, *_):
        pass  # Do not persist request paths, bodies, credentials or project data.

    def send_result(self, result):
        self.close_connection = True
        self.send_response(result.status)
        for key, value in {**HEADERS, **result.headers}.items():
            self.send_header(key, value)
        self.send_header('Content-Length', str(len(result.data)))
        self.send_header('Connection', 'close')
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(result.data)

    def handle_expect_100(self):
        # The browser does not use this mechanism; reject before reading bodies.
        self.send_result(reply({'error': {'message': '不支持此请求方式。'}}, 417))
        return False

    def dispatch(self):
        try:
            result = self.route()
        except ApiError as error:
            result = error_reply(error)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            return
        except Exception:
            result = reply({'error': {'code': 'request_failed', 'message': '本地请求未完成，请检查配置后重试。'}}, 500)
        try:
            self.send_result(result)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass

    do_GET = do_HEAD = do_POST = do_PUT = do_DELETE = do_OPTIONS = do_PATCH = dispatch

    def route(self):
        hosts = self.headers.get_all('Host', [])
        if len(hosts) != 1 or hosts[0] not in (f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}'):
            raise ApiError(403, 'host_rejected', '此服务仅支持本机访问。')
        origin = 'http://' + hosts[0]
        if not self.path.startswith('/') or self.path.startswith('//'):
            raise ApiError(400, 'invalid_request', '请求地址无效。')
        url = urlsplit(self.path)
        if url.path.startswith('/api/'):
            origins = self.headers.get_all('Origin', [])
            if self.headers.get('Sec-Fetch-Site') == 'cross-site' or origins and (len(origins) != 1 or origins[0] != origin):
                raise ApiError(403, 'origin_rejected', '请从当前本地工作台发起请求。')
            if url.path == '/api/health' and self.command == 'GET':
                return reply({'ok': True, 'mode': 'local-python', 'version': '1.4.0'})
            if url.path == '/api/connectivity' and self.command == 'GET':
                return self.run_api(lambda cancel: self.connectivity(cancel))
            if url.path == '/api/knowledge/status' and self.command == 'GET':
                return reply(embedding_status())
            if url.path not in ('/api/chat', '/api/images', '/api/test', '/api/model3d', '/api/revisions'):
                raise ApiError(404, 'not_found', '接口不存在。')
            if self.command != 'POST':
                raise ApiError(405, 'method_not_allowed', '请使用 POST 请求。')
            if origins != [origin]:
                raise ApiError(403, 'origin_rejected', '请从当前本地工作台发起请求。')
            if not re.match(r'^application/json(?:\s*;|$)', self.headers.get('Content-Type', ''), re.I):
                raise ApiError(415, 'unsupported_media_type', '请提交 JSON 数据。')
            lengths = self.headers.get_all('Content-Length', [])
            if self.headers.get('Transfer-Encoding') or len(lengths) != 1 or not re.fullmatch(r'[0-9]{1,9}', lengths[0]):
                raise ApiError(400, 'invalid_request', '请提供有效的请求长度。')
            length = int(lengths[0])
            limit = 6 * 1024 * 1024 if url.path == '/api/model3d' else 12 * 1024 * 1024 if url.path == '/api/revisions' else 384 * 1024
            if length > limit:
                raise ApiError(413, 'payload_too_large', '提交的数据超过当前功能的大小限制。')
            data = self.rfile.read(length)
            if len(data) != length:
                raise ApiError(400, 'invalid_request', '提交的数据不完整。')
            try:
                payload = loads(data)
            except (ValueError, RecursionError):
                raise ApiError(400, 'invalid_request', 'JSON 数据格式不正确。') from None
            if not isinstance(payload, dict):
                raise ApiError(400, 'invalid_request', '请求内容格式不正确。')
            if url.path == '/api/revisions':
                return self.run_api(lambda cancel: revision_api(payload, self.server.fetcher, cancel))
            return self.run_api(lambda cancel: model_api(payload, self.server.fetcher, cancel) if url.path == '/api/model3d' else agent_api(payload, url.path[5:], self.server.fetcher, cancel))
        if self.command not in ('GET', 'HEAD'):
            raise ApiError(405, 'method_not_allowed', '请使用 GET 或 HEAD。')
        return self.static(url.path)

    def static(self, encoded):
        try:
            if re.search(r'%(?![a-fA-F0-9]{2})', encoded):
                raise ValueError()
            name = unquote(encoded, errors='strict')
            if re.search(r'[\\\x00-\x1f]', name) or any(p.startswith('.') for p in name.split('/')):
                raise ValueError()
            path = (self.server.directory / ('index.html' if name == '/' else name.lstrip('/'))).resolve()
            if not path.is_relative_to(self.server.directory) or not path.is_file() or path.suffix.lower() not in MIMES:
                raise ValueError()
            return Result(200, path.read_bytes(), {'Content-Type': MIMES[path.suffix.lower()]})
        except (OSError, ValueError):
            raise ApiError(404, 'not_found', '文件不存在。') from None

    def run_api(self, fn):
        if not self.server.api_slots.acquire(blocking=False):
            raise ApiError(503, 'server_busy', '本地请求较多，请稍后重试。')
        cancel, finished = Cancellation(), threading.Event()

        def watch_disconnect():
            while not finished.wait(0.1):
                try:
                    readable, _, _ = select.select([self.connection], [], [], 0)
                    if readable and not self.connection.recv(1, socket.MSG_PEEK):
                        cancel.cancel()
                        return
                except OSError:
                    cancel.cancel()
                    return

        watcher = threading.Thread(target=watch_disconnect, daemon=True)
        watcher.start()
        try:
            return fn(cancel)
        finally:
            finished.set()
            watcher.join(timeout=0.3)
            self.server.api_slots.release()

    def connectivity(self, cancel):
        start = time.monotonic()
        result = {'provider': 'api.openai-proxy.org', 'credentialSent': False}
        try:
            response = self.server.fetcher('https://api.openai-proxy.org/v1/models', headers={'Accept': 'application/json'}, timeout=12, cancel=cancel)
            result.update(reachable=True, httpStatus=response.status)
            status = 200
        except Exception:
            result.update(reachable=False, code='network_failure')
            status = 502
        result['elapsedMs'] = round((time.monotonic() - start) * 1000)
        return reply(result, status)


def main():
    if sys.version_info < (3, 10):
        print('请安装 Python 3.10 或以上版本：https://www.python.org/downloads/')
        return 1
    parser = argparse.ArgumentParser(description='Rebrief Atelier 本地 Python 工作台')
    parser.add_argument('--open', action='store_true', help='启动后打开浏览器')
    args = parser.parse_args()
    try:
        port = int(os.environ.get('REBRIEF_PORT') or '8502')
        if not 1024 <= port <= 65535:
            raise ValueError()
    except ValueError:
        print('REBRIEF_PORT 需要是 1024–65535 的端口号。')
        return 1
    try:
        server = LocalServer(port)
    except OSError:
        print(f'本地服务未能启动：端口 {port} 可能已被占用，请关闭旧服务或更换 REBRIEF_PORT。')
        return 1
    url = f'http://127.0.0.1:{port}/'
    print(f'\nRebrief Atelier · Python 本地版\n{url}\n\n请保持终端打开；按 Ctrl+C 停止。\n', flush=True)
    if args.open:
        opener = threading.Timer(0.4, lambda: webbrowser.open(url))
        opener.daemon = True
        opener.start()
    signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    try:
        server.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
