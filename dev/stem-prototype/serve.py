#!/usr/bin/env python3
"""Static server for the B-134 stem-splitter prototype with COOP/COEP headers.

Cross-origin isolation (SharedArrayBuffer) unlocks multi-threaded WASM in
onnxruntime-web when the browser can use it; without the headers it simply
falls back to fewer threads. Usage: python3 serve.py [port] (default 8765).
Serves this directory.
"""
import functools
import http.server
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = http.server.ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print(f'B-134 stem prototype: http://0.0.0.0:{port}/index.html', flush=True)
    server.serve_forever()
