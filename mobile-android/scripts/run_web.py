"""Run the preserved full web application for desktop planning."""
from pathlib import Path
import os
import sys

project = Path(__file__).resolve().parents[1]
root = project / "app/src/main/assets/legacy"
os.environ.setdefault("BIRD_DB", str(project / "runtime/desktop.sqlite3"))
sys.path.insert(0, str(root / "backend"))
import server

if __name__ == "__main__":
    server.initialize()
    http = server.ThreadingHTTPServer(("127.0.0.1", 8898), server.Handler)
    print("逐野网页版 http://127.0.0.1:8898", flush=True)
    try:
        http.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        http.server_close()
