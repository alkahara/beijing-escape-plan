"""Test the exact bundled service and inventory without external model credentials."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
import urllib.request

project = Path(__file__).resolve().parents[1]
root = project / "app/src/main/assets/legacy"
sys.path.insert(0, str(project / "app/src/main/python"))
import zhuye_runtime
with tempfile.TemporaryDirectory() as temp:
    os.environ["BIRD_ADMIN_KEY"] = "local-test-admin"
    port = zhuye_runtime.start(str(root), str(Path(temp) / "test.sqlite3"), str(project / "contracts/public-route.json"))
    base = f"http://127.0.0.1:{port}"
    health = json.load(urllib.request.urlopen(base + "/api/health"))
    assert health["cities"] == 102, health
    trains = json.loads((root / "data/周末铁路车次.json").read_text(encoding="utf-8"))
    assert len(trains["records"]) == 918
    assert len(list((root / "知识库产出/飞鸟目的地知识库").glob("*.md"))) == 102
    for url in ["/#M1", "/dev/index.html", "/v2/beijing_real_rail_map_v2.html",
                "/dev/assets/travel-data.js", "/dev/assets/weekend-trains-data.js",
                "/v2/assets/rail-data.js", "/v1/public/routes/tj-haihe-01"]:
        with urllib.request.urlopen(base + url.split("#")[0]) as response:
            assert response.status == 200, url
            content = response.read()
            assert content, url
            if ".html" in url:
                assert b"android.js" in content, url
    os.environ["BIRD_TEST_URL"] = base
    # Original tests expect this exact test-only admin credential.
    os.environ["BIRD_ADMIN_KEY"] = "bird-test-admin"
    spec = importlib.util.spec_from_file_location("legacy_backend_tests", project / "tests/legacy/check_bird_backend.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromModule(module))
    zhuye_runtime._http.shutdown()
    zhuye_runtime._http.server_close()
    if not result.wasSuccessful():
        raise SystemExit(1)
    print("PASS: 102 cities, 918 historical records, 102 knowledge files, maps, public contract, original backend suite")
