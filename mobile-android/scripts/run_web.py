"""Run the preserved full web application for desktop planning."""
from pathlib import Path
import os
import sys
import secrets
import re

project = Path(__file__).resolve().parents[1]
root = project / "app/src/main/assets/legacy"
config = project / '.env.local'
if config.is_file():
    for line in config.read_text(encoding='utf-8-sig').splitlines():
        if line.lstrip().startswith('#') or '=' not in line:
            continue
        name, value = line.split('=', 1)
        if re.fullmatch(r'BIRD_[A-Z_]+', name.strip()):
            os.environ.setdefault(name.strip(), value.strip().strip('"').strip("'"))
os.environ.setdefault("BIRD_DB", str(project / "runtime/desktop.sqlite3"))
sys.path.insert(0, str(root / "backend"))
import server

if __name__ == "__main__":
    keyfile = Path(os.environ['BIRD_DB']).parent / 'local-review-key.txt'
    keyfile.parent.mkdir(parents=True, exist_ok=True)
    if not keyfile.exists():
        keyfile.write_text(secrets.token_urlsafe(32), encoding='utf-8')
    os.environ.setdefault('BIRD_ADMIN_KEY', keyfile.read_text(encoding='utf-8'))
    server.initialize()
    http = server.ThreadingHTTPServer(("127.0.0.1", 8898), server.Handler)
    print("逐野网页版 http://127.0.0.1:8898", flush=True)
    try:
        http.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        http.server_close()
