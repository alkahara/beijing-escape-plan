import copy
import json
import sqlite3
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy/backend'))
import shared_gateway as gateway
import collaboration_v2 as collaboration

class Response:
    def respond(self,body,status=200):return status,body

def database():
    db=sqlite3.connect(':memory:');db.row_factory=sqlite3.Row
    db.executescript('PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT); CREATE TABLE records(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),kind TEXT,data TEXT,visibility TEXT,created REAL,updated REAL);')
    return db

class SharedGateway(unittest.TestCase):
    def setUp(self):
        self.remote=database();self.local={};self.calls=[]
        for suffix in ('a','b'):
            self.remote.execute('INSERT INTO users VALUES(?,?)',('remote-'+suffix,'remote-'+suffix))
            db=database();db.execute('INSERT INTO users VALUES(?,?)',(suffix,suffix));self.local[suffix]=db
            plan={'title':'天津一日','city':'天津','cities':['天津'],'date':'2027-01-02','budget':600,
                  'costs':{'food':10,'rail':100},'stops':[{'id':'river','name':'海河','minutes':60,'state':'done','actualArrival':'private-arrival','photos':['private-node-photo']}],
                  'notes':[{'text':'private-note','photo':'private-image'}],'emotion':'private-emotion','actualBranches':[{'name':'private-branch'}]}
            db.execute('INSERT INTO records VALUES(?,?,?,?,?,?,?)',('trip-'+suffix,suffix,'trip',json.dumps(plan),'private',0,0))
        self.transport=patch.object(gateway,'exchange',side_effect=self.exchange);self.transport.start()
        for uid in self.local:self.configure(uid)
    def tearDown(self):
        self.transport.stop();self.remote.close()
        for db in self.local.values():db.close()
    def exchange(self,base,path,method,data=None,session=''):
        self.calls.append((path,copy.deepcopy(data)))
        if path.startswith('/api/auth/'):
            return 200,{'id':'remote-'+data['username']},'remote-session-'+data['username']+'-'*30
        uid='remote-'+('a' if session.startswith('remote-session-a') else 'b')
        status,body=collaboration.handle(Response(),self.remote,uid,method,path,data or {})
        return status,body,''
    def configure(self,uid):
        return gateway.configure(Response(),self.local[uid],uid,'POST',{'url':'https://shared.example','username':uid*2,'password':'test-password-2026'})
    def forward(self,uid,path='',data=None,method='POST'):
        return gateway.forward(Response(),self.local[uid],uid,method,'/api/collaboration'+path,data or {})
    def create(self):
        # Fixture remote identities use a/b while the real API requires two characters.
        for uid in self.local:
            self.local[uid].execute('UPDATE shared_connections SET remote_user=?,session=? WHERE owner=?',('remote-'+uid,'remote-session-'+uid+'-'*30,uid))
        _,created=self.forward('a',data={'tripId':'trip-a','notes':'must-not-forward'})
        self.room=created['room']['id']
        self.forward('b','/join',{'tripId':'trip-b','invite':created['invite']})
    def action(self,uid,action,**data):
        _,current=self.forward(uid,'/'+self.room,method='GET')
        return self.forward(uid,'/'+self.room+'/'+action,{'revision':current['room']['revision'],**data})
    def test_shared_plan_whitelist_has_no_actual_history(self):
        self.create()
        body=self.remote.execute('SELECT body FROM shared_plans').fetchone()[0]
        self.assertNotIn('private-',body)
        self.assertEqual(self.remote.execute('SELECT COUNT(*) FROM records').fetchone()[0],0)
        outgoing=next(data for path,data in self.calls if path=='/api/collaboration' and data)
        self.assertEqual(set(outgoing),{'devicePlan'})
        self.assertNotIn('budget',outgoing['devicePlan'])
        self.assertEqual(outgoing['devicePlan']['stops'][0]['state'],'pending')
    def test_copy_stays_local_and_is_idempotent(self):
        self.create();self.action('a','cost',title='共同午餐',total=40,category='food',participants=['remote-a','remote-b'],unit='person')
        _,room=self.forward('a','/'+self.room,method='GET');self.action('a','confirm',version=room['room']['version']);_,room=self.forward('b','/'+self.room,method='GET')
        self.action('b','confirm',version=room['room']['version'])
        _,first=self.action('a','copy');_,again=self.action('a','copy')
        self.assertEqual(first['id'],again['id'])
        row=self.local['a'].execute('SELECT data FROM records WHERE id=?',(first['id'],)).fetchone();plan=json.loads(row[0])
        self.assertEqual(plan['budget'],600);self.assertEqual(plan['costs']['food'],30)
        self.assertEqual(plan['costs']['rail'],100);self.assertEqual(plan['notes'],[])
        self.assertEqual(plan['stops'][0]['state'],'pending')
        self.assertEqual(self.remote.execute('SELECT COUNT(*) FROM records').fetchone()[0],0)
        self.assertEqual(self.local['a'].execute('SELECT COUNT(*) FROM records').fetchone()[0],2)
        self.assertTrue(any(path.endswith('/device-copy') for path,_ in self.calls))
        self.assertFalse(any('/api/records' in path or '/api/media' in path for path,_ in self.calls))
        gateway.configure(Response(),self.local['a'],'a','DELETE',{})
        self.assertIsNone(gateway.connection(self.local['a'],'a'))
        self.assertIsNotNone(self.local['a'].execute('SELECT id FROM records WHERE id=?',(first['id'],)).fetchone())
    def test_connection_status_does_not_expose_remote_session(self):
        _,status=gateway.configure(Response(),self.local['a'],'a','GET',{})
        self.assertNotIn('session',status);self.assertNotIn('password',status)
        self.assertEqual(set(status),{'connected','url','username'})
    def test_private_constraints_checked_before_remote_confirmation(self):
        self.create();db=self.local['a']
        plan=json.loads(db.execute("SELECT data FROM records WHERE id='trip-a'").fetchone()[0]);plan['budget']=1
        db.execute("UPDATE records SET data=? WHERE id='trip-a'",(json.dumps(plan),))
        _,room=self.forward('a','/'+self.room,method='GET')
        with self.assertRaisesRegex(ValueError,'本人的预算'):
            self.action('a','confirm',version=room['room']['version'])
        self.assertFalse(any(path.endswith('/confirm') for path,_ in self.calls))
        self.assertFalse(any('private-note' in json.dumps(data) for _,data in self.calls))
    def test_remote_failure_does_not_change_local_library(self):
        before=self.local['a'].execute('SELECT data FROM records').fetchone()[0]
        with patch.object(gateway,'exchange',return_value=(401,{'error':'同行登录已过期'},'')):
            status,_=self.forward('a',data={'tripId':'trip-a'})
        self.assertEqual(status,401)
        self.assertEqual(self.local['a'].execute('SELECT data FROM records').fetchone()[0],before)
        self.assertEqual(self.local['a'].execute('SELECT COUNT(*) FROM shared_bindings').fetchone()[0],0)
    def test_cross_account_trip_and_noncollaboration_paths_blocked(self):
        with self.assertRaises(PermissionError):self.forward('a',data={'tripId':'trip-b'})
        for path in ('/api/records','/api/media/abc','/api/collaboration/../../records'):
            self.assertEqual(gateway.forward(Response(),self.local['a'],'a','POST',path,{})[0],404)
    def test_delete_account_cascades_only_local_connection_metadata(self):
        self.create();db=self.local['a'];db.execute("DELETE FROM records WHERE user_id='a'");db.execute("DELETE FROM users WHERE id='a'")
        self.assertEqual(db.execute('SELECT COUNT(*) FROM shared_connections').fetchone()[0],0)
        self.assertEqual(db.execute('SELECT COUNT(*) FROM shared_bindings').fetchone()[0],0)
        self.assertEqual(self.remote.execute('SELECT COUNT(*) FROM shared_plans').fetchone()[0],1)
    def test_service_root_validation(self):
        for url in ('http://host','file:///secret','https://user:password@host','https://host/path','https://host?q=1','https://host/#x'):
            with self.assertRaises(ValueError):gateway.address(url)
        self.assertEqual(gateway.address('https://shared.example/'),'https://shared.example')

if __name__=='__main__':unittest.main()
