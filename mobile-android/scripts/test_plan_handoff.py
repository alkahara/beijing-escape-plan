"""Exercise the actual file handoff between two independent local services."""
from contextlib import closing
import json
import multiprocessing
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import http.cookiejar
import urllib.request

PROJECT = Path(__file__).resolve().parents[1]


def serve(database, pipe, stop):
    sys.path.insert(0, str(PROJECT / 'app/src/main/python'))
    import zhuye_runtime
    port = zhuye_runtime.start(str(PROJECT / 'app/src/main/assets/legacy'), database,
                               str(PROJECT / 'contracts/public-route.json'))
    pipe.send(port)
    pipe.close()
    stop.wait()
    zhuye_runtime._http.shutdown()
    zhuye_runtime._http.server_close()


def snapshot(path):
    with closing(sqlite3.connect(path)) as db:
        assert db.execute('SELECT COUNT(*) FROM users').fetchone()[0] == 1
        rows = db.execute("SELECT data FROM records WHERE kind='trip'").fetchall()
        assert len(rows) == 1
        return json.loads(rows[0][0])


def reopened_plan(base, path):
    with closing(sqlite3.connect(path)) as db:
        username = db.execute('SELECT username FROM users').fetchone()[0]
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    payload = json.dumps({'username': username, 'password': 'local-password-2026'}).encode()
    with opener.open(urllib.request.Request(base + '/api/auth/login', data=payload,
                     headers={'Content-Type': 'application/json'}), timeout=15) as response:
        assert response.status == 200
    with opener.open(base + '/api/records', timeout=15) as response:
        trips = [r for r in json.load(response)['items'] if r['kind'] == 'trip']
        assert len(trips) == 1
        return trips[0]['data']


def main():
    ctx = multiprocessing.get_context('spawn')
    running = []
    with tempfile.TemporaryDirectory(prefix='zhuye-handoff-') as folder:
        paths = [Path(folder) / name / 'personal.sqlite3' for name in ('desktop', 'phone')]
        for path in paths:
            path.parent.mkdir()

        def start(path):
            receive, send = ctx.Pipe(duplex=False)
            stop = ctx.Event()
            process = ctx.Process(target=serve, args=(str(path), send, stop))
            process.start()
            running.append((process, stop))
            send.close()
            try:
                if not receive.poll(20):
                    raise RuntimeError('Local service startup timed out')
                return 'http://127.0.0.1:' + str(receive.recv())
            finally:
                receive.close()

        def shutdown():
            for process, stop in running:
                stop.set()
            for process, stop in running:
                process.join(5)
                if process.is_alive():
                    process.terminate()
                    process.join(5)
            running.clear()

        try:
            desktop, phone = [start(path) for path in paths]
            assert desktop != phone
            env = dict(os.environ, BIRD_TEST_URL=desktop, BIRD_PHONE_TEST_URL=phone)
            subprocess.run(['node', 'tests/plan-handoff.cjs'], cwd=PROJECT,
                           env=env, check=True, timeout=150)
            before = [snapshot(path) for path in paths]
            assert before[0]['notes'][0]['text'] == '私人随笔不可交接'
            assert before[1]['notes'][0]['text'] == '手机独立记录'
            assert before[0]['stops'][0]['minutes'] == 95
            assert before[1]['stops'][0]['minutes'] == 60
            assert before[1]['stops'][0]['state'] == 'arrived'
            shutdown()
            # Phone reads its plan while the desktop service is still stopped.
            phone = start(paths[1])
            assert reopened_plan(phone, paths[1]) == before[1]
            desktop = start(paths[0])
            assert reopened_plan(desktop, paths[0]) == before[0]
            assert before == [snapshot(path) for path in paths]
            print('PASS: two independent runtime processes and databases; file-only handoff, '
                  'divergent local plans/private notes, persisted after both services restart')
        finally:
            shutdown()


if __name__ == '__main__':
    main()
