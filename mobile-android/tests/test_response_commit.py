import io
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy/backend'))
from server import Handler


class CommitBeforeResponse(unittest.TestCase):
    def test_success_is_visible_before_response_body_is_written(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'state.sqlite3'
            writer=sqlite3.connect(path);reader=sqlite3.connect(path)
            try:
                writer.execute('CREATE TABLE events(value TEXT)');writer.commit()
                writer.execute("INSERT INTO events VALUES('saved')")
                class Sink(io.BytesIO):
                    def write(self, body):
                        self.visible=reader.execute('SELECT COUNT(*) FROM events').fetchone()[0]
                        return super().write(body)
                handler=Handler.__new__(Handler);handler._api_connection=writer;handler.wfile=Sink()
                handler.send_response=lambda *args:None;handler.send_header=lambda *args:None;handler.end_headers=lambda:None
                handler.respond({'ok':True})
                self.assertEqual(handler.wfile.visible,1)
                writer.execute("INSERT INTO events VALUES('rejected')")
                handler.respond({'error':'conflict'},409)
                self.assertEqual(reader.execute('SELECT COUNT(*) FROM events').fetchone()[0],1)
            finally:
                writer.close();reader.close()
