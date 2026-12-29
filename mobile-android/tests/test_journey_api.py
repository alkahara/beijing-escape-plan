import json
import sqlite3
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy/backend'))
import journey_api

class Handler:
    def respond(self,data,status=200):return status,data

class Proposals(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(':memory:');self.db.row_factory=sqlite3.Row
        self.db.execute('CREATE TABLE records(id TEXT,user_id TEXT,kind TEXT,data TEXT,updated REAL)')
        self.plan={'title':'天津','status':'travelling','stops':[{'id':'river','name':'海河','minutes':60}]}
        self.db.execute('INSERT INTO records VALUES(?,?,?,?,?)',('trip','owner','trip',json.dumps(self.plan),0))
    def tearDown(self):self.db.close()
    def call(self,action,data,uid='owner'):
        with self.db:return journey_api.handle(Handler(),self.db,uid,'POST','/api/journey/'+action,{'tripId':'trip',**data})
    def stored(self):return json.loads(self.db.execute('SELECT data FROM records').fetchone()[0])
    def test_preview_is_read_only_and_requires_explicit_apply(self):
        _,result=self.call('preview',{'change':{'id':'river','minutes':30}})
        self.assertEqual(self.stored(),self.plan)
        self.call('apply',{'proposalId':result['proposalId']})
        self.assertEqual(self.stored()['stops'][0]['minutes'],90)
        with self.assertRaises(ValueError):self.call('apply',{'proposalId':result['proposalId']})
    def test_newer_note_prevents_stale_overwrite(self):
        _,proposal=self.call('preview',{'change':{'id':'river','minutes':30}})
        updated={**self.plan,'notes':[{'text':'刚写下的随笔'}]}
        self.db.execute('UPDATE records SET data=?',(json.dumps(updated),))
        self.assertEqual(self.call('apply',{'proposalId':proposal['proposalId']})[0],409)
        self.assertEqual(self.stored()['notes'],updated['notes'])
    def test_private_trip_and_proposal_owner(self):
        with self.assertRaises(PermissionError):self.call('preview',{'change':{'id':'river','minutes':30}},'stranger')
    def test_expiration_and_empty_plan(self):
        _,proposal=self.call('preview',{'change':{'id':'river','minutes':30}})
        self.db.execute('UPDATE journey_proposals SET expires=0')
        with self.assertRaises(ValueError):self.call('apply',{'proposalId':proposal['proposalId']})
        with self.assertRaises(ValueError):self.call('edit-preview',{'patch':{'stops':[]}})
    def test_locked_appointment_conflict_cannot_be_applied(self):
        self.plan.update({'startAt':'2027-01-02T09:00','returnDeparture':'2027-01-02T10:00'})
        self.plan['stops'][0].update({'travelMinutes':0,'locked':True})
        self.db.execute('UPDATE records SET data=?',(json.dumps(self.plan),))
        _,proposal=self.call('preview',{'change':{'id':'river','minutes':30}})
        self.assertEqual(self.call('apply',{'proposalId':proposal['proposalId']})[0],409)
        self.assertEqual(self.stored(),self.plan)

if __name__=='__main__':unittest.main()
