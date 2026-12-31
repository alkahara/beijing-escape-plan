"""Live browser account switching through a private gateway and verified HTTPS."""
from contextlib import closing
import multiprocessing
import os
from pathlib import Path
import sqlite3
import subprocess
import tempfile
from test_shared_transport import PROJECT, certificate, serve


def main():
    ctx = multiprocessing.get_context('spawn')
    processes = []
    with tempfile.TemporaryDirectory(prefix='zhuye-switch-') as temp:
        folder = Path(temp)
        cert, key = certificate(folder)

        def start(name, tls):
            receive, send = ctx.Pipe(duplex=False)
            process = ctx.Process(target=serve, args=(str(folder / (name + '.sqlite3')),
                    cert if tls else '', key if tls else '', cert, send))
            process.start()
            processes.append(process)
            send.close()
            try:
                if not receive.poll(20):
                    raise RuntimeError('Service startup timed out: ' + name)
                return ('https://localhost:' if tls else 'http://127.0.0.1:') + str(receive.recv())
            finally:
                receive.close()

        try:
            remote, local = start('shared', True), start('personal', False)
            env = dict(os.environ, BIRD_TEST_URL=local, BIRD_SHARED_TEST_URL=remote)
            subprocess.run(['node', 'tests/shared-switch-live.cjs'], cwd=PROJECT,
                           env=env, check=True, timeout=240)
            with closing(sqlite3.connect(folder / 'shared.sqlite3')) as db:
                assert db.execute('SELECT COUNT(*) FROM users').fetchone()[0] == 2
                assert db.execute('SELECT COUNT(*) FROM records').fetchone()[0] == 0
                rooms = db.execute('SELECT body FROM shared_plans').fetchall()
                assert len(rooms) == 1
                assert 'live-private-note' not in rooms[0][0]
            with closing(sqlite3.connect(folder / 'personal.sqlite3')) as db:
                assert db.execute('SELECT COUNT(*) FROM users').fetchone()[0] == 1
                assert db.execute('SELECT COUNT(*) FROM records').fetchone()[0] == 1
            print('PASS: independent personal/shared SQLite libraries; two remote accounts, '
                  'no remote personal records or private note; certificate verification enabled')
        finally:
            for process in processes:
                if process.is_alive():
                    process.terminate()
                process.join(5)


if __name__ == '__main__':
    main()
