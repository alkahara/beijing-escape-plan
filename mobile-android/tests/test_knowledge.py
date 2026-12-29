import os
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy/backend'))
import knowledge

class Handler:
    headers={'X-Admin-Key':'test-key'}
    def user(self,con):return {'id':'user'}
    def respond(self,body,status=200):return status,body

class Knowledge(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:');self.db.row_factory=sqlite3.Row
        self.environment=patch.dict(os.environ,{'BIRD_ADMIN_KEY':'test-key'});self.environment.start()
    def tearDown(self):self.db.close();self.environment.stop()
    def call(self,method,path='',data=None,handler=None):
        return knowledge.handle(handler or Handler(),self.db,method,'/api/admin/knowledge'+path,data or {},{})
    def test_sources_preserved(self):
        seeds=knowledge.items(self.db,'天津市区');self.assertGreater(len(seeds),0)
        self.assertTrue(all(s['sources'] for s in seeds));self.assertTrue(all(s['verification']=='historical' for s in seeds))
    def test_admin_key_required(self):
        class Stranger(Handler):headers={}
        self.assertEqual(self.call('GET',handler=Stranger())[0],403)
    def test_edit_existing_and_stale_version(self):
        seed=knowledge.items(self.db)[0]
        updated={**seed,'summary':'人工核查后的简介'}
        status,result=self.call('PATCH','/'+seed['id'],{'revision':0,'item':updated})
        self.assertEqual(status,200);self.assertEqual(result['item']['revision'],1)
        self.assertEqual(self.call('PATCH','/'+seed['id'],{'revision':0,'item':updated})[0],409)
        self.assertEqual(self.call('DELETE','/'+seed['id'],{'revision':1})[0],200)
        self.assertFalse(any(r['id']==seed['id'] for r in knowledge.items(self.db)))
    def test_reject_unsafe_sources_and_unlicensed_photos(self):
        body={'city':'天津','kind':'sight','name':'海河'}
        with self.assertRaises(ValueError):knowledge.validate({**body,'sources':[{'url':'javascript:alert(1)'}]})
        with self.assertRaises(ValueError):knowledge.validate({**body,'photos':[{'url':'https://example.com/a.jpg'}]})
    def test_coordinates_and_prices(self):
        body={'city':'天津','kind':'sight','name':'海河'}
        for patch in [{'latitude':39},{'price':float('nan')},{'longitude':181,'latitude':39}]:
            with self.assertRaises(ValueError):knowledge.validate({**body,**patch})

if __name__=='__main__':unittest.main()
