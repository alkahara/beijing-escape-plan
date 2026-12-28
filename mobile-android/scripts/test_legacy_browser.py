import os
from pathlib import Path
import subprocess
import sys
import tempfile
project = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(project / "app/src/main/python"))
import zhuye_runtime
with tempfile.TemporaryDirectory() as temp:
    port = zhuye_runtime.start(str(project / "app/src/main/assets/legacy"), str(Path(temp) / "browser.sqlite3"), str(project / "contracts/public-route.json"))
    env = dict(os.environ, BIRD_TEST_URL=f"http://127.0.0.1:{port}")
    try:
        for file in (sys.argv[1:] or ["tests/legacy/check_bird_ui.cjs", "tests/mobile-web.cjs"]):
            completed = subprocess.run(["node", file], cwd=project, env=env)
            if completed.returncode:
                raise SystemExit(completed.returncode)
    finally:
        zhuye_runtime._http.shutdown()
        zhuye_runtime._http.server_close()
