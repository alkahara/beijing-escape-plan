"""Run the original service in app-private storage."""
import importlib
import os
import sys
import threading
from pathlib import Path

_http = None
_lock = threading.Lock()

def start(root, database, public_route):
    global _http
    with _lock:
        if _http:
            return _http.server_port
        root = Path(root)
        os.environ["BIRD_DB"] = str(database)
        os.environ.pop("BIRD_MODEL_KEY", None)
        # Keep the existing review tools available to this device's owner.
        admin_file = Path(database).parent / "local-review-key.txt"
        if not admin_file.exists():
            import secrets
            admin_file.write_text(secrets.token_urlsafe(32), encoding="utf-8")
        os.environ.setdefault("BIRD_ADMIN_KEY", admin_file.read_text(encoding="utf-8"))
        sys.path.insert(0, str(root / "backend"))
        server = importlib.import_module("server")
        server.initialize()
        class AndroidHandler(server.Handler):
            def do_GET(self):
                from urllib.parse import urlparse, parse_qs, quote
                import html
                parsed = urlparse(self.path)
                if parsed.path == "/android/library":
                    files = sorted((root / "知识库产出/飞鸟目的地知识库").glob("*.md"))
                    heading = "<h1>原始目的地资料库</h1><p>102份资料，内容沿用旧版，价格与时刻出发前核实。</p>"
                    links = "".join('<p><a href="/android/document?path=' + quote(str(f.relative_to(root)).replace(chr(92), "/")) + '">' + html.escape(f.stem) + "</a></p>" for f in files)
                    return self.document(heading + links)
                if parsed.path == "/android/document":
                    relative = parse_qs(parsed.query).get("path", [""])[0]
                    target = (root / relative).resolve()
                    if (not target.is_relative_to(root / "知识库产出") or target.suffix != ".md" or not target.is_file()):
                        return self.respond({"error": "资料不存在"}, 404)
                    return self.document("<h1>" + html.escape(target.stem) + "</h1><pre>" + html.escape(target.read_text(encoding="utf-8-sig")) + "</pre>")
                if self.path == "/v1/public/routes/tj-haihe-01":
                    import json
                    return self.respond(json.loads(Path(public_route).read_text(encoding="utf-8")))
                return super().do_GET()
            def document(self, body):
                content = ('<!doctype html><html lang="zh-CN"><head><meta name="viewport" content="width=device-width,initial-scale=1">'
                    '<style>body{font:16px/1.8 sans-serif;background:#faf6e9;color:#293d35;padding:18px}a{color:#236354}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}h1{font-size:23px}</style></head><body>' + body + '</body></html>').encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(content)))
                self.end_headers()
                self.wfile.write(content)
            def static(self, path):
                from urllib.parse import unquote
                relative = "dev/bird/index.html" if path == "/" else unquote(path).lstrip("/")
                target = (root / relative).resolve()
                if (relative.startswith("data/") and target.is_relative_to(root / "data")
                        and target.is_file() and target.suffix == ".xlsx"):
                    content = target.read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                    self.send_header("Content-Disposition", "attachment; filename=Zhuye-historical-trains.xlsx")
                    self.send_header("Content-Length", str(len(content)))
                    self.end_headers()
                    self.wfile.write(content)
                    return
                if (relative.startswith(("dev/", "v2/")) and target.is_relative_to(root)
                        and target.is_file() and target.suffix == ".html"):
                    html = target.read_text(encoding="utf-8-sig")
                    adapter = '<link rel="stylesheet" href="/dev/bird/android.css"><script src="/dev/bird/android.js" defer></script>'
                    content = html.replace("</head>", adapter + "</head>").encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(content)))
                    self.end_headers()
                    self.wfile.write(content)
                else:
                    super().static(path)
        try:
            _http = server.ThreadingHTTPServer(("127.0.0.1", 47878), AndroidHandler)
        except OSError:
            _http = server.ThreadingHTTPServer(("127.0.0.1", 0), AndroidHandler)
        threading.Thread(target=_http.serve_forever, daemon=True, name="ZhuyeLocalWeb").start()
        return _http.server_port
