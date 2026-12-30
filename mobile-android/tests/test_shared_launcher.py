from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]

class SharedLauncher(unittest.TestCase):
    def test_personal_database_is_refused_and_not_modified(self):
        with tempfile.TemporaryDirectory() as temp:
            database=Path(temp)/'personal.sqlite3'
            db=sqlite3.connect(database)
            try:
                db.execute('CREATE TABLE records(id TEXT,data TEXT)')
                db.execute("INSERT INTO records VALUES('private','personal memory')");db.commit()
            finally:db.close()
            original=database.read_bytes()
            result=subprocess.run([sys.executable,str(ROOT/'scripts/run_shared.py'),'--database',str(database)],capture_output=True,timeout=20)
            self.assertEqual(result.returncode,2)
            self.assertEqual(database.read_bytes(),original)

if __name__=='__main__':unittest.main()
