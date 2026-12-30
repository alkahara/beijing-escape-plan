import copy
import json
import sqlite3
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app/src/main/assets/legacy/backend"))
import collaboration_v2 as module

class Response:
    def respond(self, data, status=200):
        return status, data

class Collaboration(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript("CREATE TABLE users(id TEXT,username TEXT); CREATE TABLE records(id TEXT PRIMARY KEY,user_id TEXT,kind TEXT,data TEXT,visibility TEXT,created REAL,updated REAL);")
        for uid in ["a", "b", "c", "d", "e"]:
            self.db.execute("INSERT INTO users VALUES(?,?)", (uid, uid))
            plan = {"title": "天津", "cities": ["天津"], "date": "2027-01-02",
                    "stops": [{"id": "river", "name": "海河", "minutes": 60, "travelMinutes": 0}]}
            self.db.execute("INSERT INTO records VALUES(?,?,?,?,?,?,?)", ("trip-" + uid, uid, "trip", json.dumps(plan), "private", 0, 0))
        _, result = self.call("a", "POST", "", {"tripId": "trip-a"})
        self.rid = result["room"]["id"]
        self.invite = result["invite"]
    def tearDown(self):
        self.db.close()
    def call(self, uid, method, suffix, data=None):
        with self.db:
            return module.handle(Response(), self.db, uid, method, "/api/collaboration" + suffix, data or {})
    def room(self, uid="a"):
        return self.call(uid, "GET", "/" + self.rid)[1]["room"]
    def join(self, uid="b"):
        return self.call(uid, "POST", "/join", {"invite": self.invite, "tripId": "trip-" + uid})
    def action(self, uid, action, **data):
        room = self.room(uid)
        return self.call(uid, "POST", "/" + self.rid + "/" + action, {"revision": room["revision"], **data})
    def test_common_and_private_copy(self):
        self.join()
        room = self.room()
        self.assertEqual(room["items"][0]["status"], "approved")
        version = room["version"]
        self.action("a", "confirm", version=version)
        self.action("b", "confirm", version=version)
        self.assertTrue(self.room()["finalized"])
        a = self.action("a", "copy")[1]["id"]
        b = self.action("b", "copy")[1]["id"]
        self.assertNotEqual(a, b)
        self.assertEqual(self.action("a", "copy")[1]["id"], a)
        self.db.execute("UPDATE records SET data=? WHERE id=?", ('{"title":"changed"}', a))
        self.assertNotEqual(self.db.execute("SELECT data FROM records WHERE id=?", (a,)).fetchone()[0], self.db.execute("SELECT data FROM records WHERE id=?", (b,)).fetchone()[0])
    def test_edit_invalidates_confirmations(self):
        self.join()
        room = self.room()
        self.action("a", "confirm", version=room["version"])
        key = room["items"][0]["key"]
        self.action("b", "lock", key=key)
        self.action("b", "edit", key=key, patch={"minutes": 90})
        self.assertTrue(all(m["confirmed"] is None for m in self.room()["members"]))
        self.assertTrue(self.room()["changes"])
    def test_node_lock_and_stale_revision(self):
        self.join(); room = self.room()
        key = room["items"][0]["key"]
        self.action("a", "lock", key=key)
        self.assertEqual(self.action("b", "lock", key=key)[0], 409)
        status, _ = self.call("b", "POST", "/" + self.rid + "/comment", {"revision": room["revision"], "text": "old"})
        self.assertEqual(status, 409)
    def test_missing_votes_block_final(self):
        plan = json.loads(self.db.execute("SELECT data FROM records WHERE id='trip-b'").fetchone()[0])
        plan["stops"].append({"id": "museum", "name": "博物馆", "minutes": 60})
        self.db.execute("UPDATE records SET data=? WHERE id='trip-b'", (json.dumps(plan),))
        self.join()
        self.assertFalse(self.room()["canFinalize"])
        with self.assertRaises(ValueError):
            self.action("a", "confirm", version=self.room()["version"])
    def test_capacity_and_ownership(self):
        for uid in ("b", "c", "d"):
            self.join(uid)
        with self.assertRaises(ValueError):
            self.join("e")
        with self.assertRaises(PermissionError):
            self.call("e", "POST", "", {"tripId": "trip-a"})
    def test_cents_sum_exactly(self):
        self.join(); self.join("c")
        self.action("a", "cost", total=100, participants=["a", "b", "c"], title="房费")
        shares = self.room()["costs"][0]["shares"]
        self.assertEqual(round(sum(shares.values()), 2), 100)
    def test_delete_hides_only_current_member(self):
        self.join()
        self.action("a", "delete")
        self.assertEqual(len(self.room("b")["members"]), 1)
        self.action("b", "delete")
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM shared_plans").fetchone()[0], 0)
    def test_private_budget_and_costs_survive_independent_copy(self):
        self.join()
        self.action('a', 'budget', budget=600)
        self.action('a', 'cost', total=200, category='lodging', participants=['a','b'], title='住宿')
        self.assertEqual(self.room()['myBudget'],600)
        self.assertIsNone(self.room('b')['myBudget'])
        self.assertTrue(all('privateBudget' not in member for member in self.room('b')['members']))
        version=self.room()['version']
        self.action('a','confirm',version=version);self.action('b','confirm',version=version)
        plan=self.action('a','copy')[1]['plan']
        self.assertEqual(plan['budget'],600)
        self.assertEqual(plan['costs']['lodging'],100)
        self.assertEqual(plan['stops'][0]['state'],'pending')
    def test_finalized_entry_deletion_does_not_block_remaining_member_copy(self):
        self.join()
        version=self.room()['version']
        self.action('a','confirm',version=version)
        self.action('b','confirm',version=version)
        first=self.action('a','copy')[1]['id']
        self.action('a','delete')
        remaining=self.room('b')
        self.assertTrue(remaining['finalized'])
        self.assertEqual(remaining['version'],version)
        second=self.action('b','copy')[1]['id']
        self.assertNotEqual(first,second)
        self.action('b','delete')
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM shared_plans').fetchone()[0],0)
        self.assertEqual(self.db.execute('SELECT COUNT(*) FROM records WHERE id IN (?,?)',(first,second)).fetchone()[0],2)
    def test_own_budget_blocks_confirmation_when_shared_cost_is_too_high(self):
        self.join();self.action('a','budget',budget=10)
        self.action('b','cost',total=100,category='food',participants=['a','b'],title='饮食')
        with self.assertRaises(ValueError):
            self.action('a','confirm',version=self.room()['version'])

    def test_disputed_alternative_stays_out_after_opponent_removes_entry(self):
        trip=json.loads(self.db.execute("SELECT data FROM records WHERE id='trip-b'").fetchone()[0])
        trip['stops'].append({'id':'museum','name':'博物馆','minutes':60,'travelMinutes':0})
        self.db.execute("UPDATE records SET data=? WHERE id='trip-b'",(json.dumps(trip),))
        self.join()
        alternative=next(i for i in self.room()['items'] if i['node']['name']=='博物馆')
        self.action('a','vote',key=alternative['key'],choice='no')
        version=self.room()['version']
        self.action('a','confirm',version=version);self.action('b','confirm',version=version)
        self.action('a','delete')
        copied=self.action('b','copy')[1]['plan']
        self.assertEqual([n['name'] for n in copied['stops']],['海河'])

if __name__ == "__main__":
    unittest.main()
