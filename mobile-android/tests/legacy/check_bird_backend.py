"""Run against an active local server. Creates isolated test users and deletes their content."""
import http.cookiejar
import json
import os
import secrets
import time
import unittest
import urllib.request
import urllib.error
from urllib.parse import quote
import tempfile
import threading
import sys
from pathlib import Path

BASE = os.environ.get('BIRD_TEST_URL', '')


def setUpModule():
    global BASE, test_server, temp_dir
    if BASE:
        return
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
    os.environ['BIRD_MODEL_KEY'] = ''
    os.environ['BIRD_ADMIN_KEY'] = 'bird-test-admin'
    import server
    temp_dir = tempfile.TemporaryDirectory()
    server.DB = Path(temp_dir.name) / 'test.sqlite3'
    server.initialize()
    test_server = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
    BASE = 'http://127.0.0.1:' + str(test_server.server_port)
    threading.Thread(target=test_server.serve_forever, daemon=True).start()


def tearDownModule():
    if 'test_server' in globals():
        test_server.shutdown()
        test_server.server_close()
        temp_dir.cleanup()


class BirdTests(unittest.TestCase):
    def client(self):
        return urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def request(self, client, path, data=None, method=None, headers=None):
        req = urllib.request.Request(BASE + '/api/' + quote(path, safe='/?=&'), json.dumps(data).encode() if data is not None else None,
                                     {'Content-Type': 'application/json', **(headers or {})}, method=method)
        try:
            with client.open(req, timeout=10) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)

    def test_complete_user_journey_and_isolation(self):
        a, b = self.client(), self.client()
        self.assertEqual(self.request(a, 'health')[1]['cities'], 102)
        self.assertEqual(self.request(a, 'records')[0], 401)
        for c in [a, b]:
            self.assertEqual(self.request(c, 'auth/register', {'username': 'test-' + secrets.token_hex(6), 'password': 'travel-test-2026'})[0], 200)
        self.assertEqual(self.request(a, 'me', {'origin': '北京', 'pace': '松弛'}, 'PATCH')[1]['user']['profile']['origin'], '北京')
        _, r = self.request(a, 'records', {'kind': 'trip', 'data': {'title': '大同周末', 'cities': ['大同'], 'status': 'draft'}})
        rid = r['id']
        self.assertEqual(self.request(b, 'records/' + rid)[0], 404)
        self.assertEqual(self.request(b, 'records/' + rid, {'data': {}}, 'PATCH')[0], 404)
        self.assertEqual(self.request(a, 'records/' + rid, {'data': {'title': '大同周末', 'status': 'travelling'}}, 'PATCH')[0], 200)
        self.assertEqual(self.request(a, 'records/' + rid)[1]['data']['status'], 'travelling')
        _, comparison = self.request(a, 'planning/compare', {'cities': ['大同','平遥'], 'origin': '北京', 'budget': 600, 'returnTime': '20:00', 'food': 80})
        self.assertEqual(len(comparison['variants']), 4)
        self.assertTrue(all(v['warnings'] for v in comparison['variants']))
        self.assertEqual(self.request(a, 'planning/compare', {'cities': ['不存在的城']})[0], 400)
        _, room = self.request(a, 'rooms', {'trip_id': rid})
        room_id = room['id']
        self.assertEqual(self.request(b, 'rooms/' + room_id)[0], 401)
        _, invitation = self.request(a, 'rooms/' + room_id + '/invite', {})
        _, joined = self.request(b, 'rooms/join', {'token': invitation['token']})
        self.assertEqual(len(joined['members']), 2)
        self.assertIn(rid, [r['id'] for r in self.request(b, 'records')[1]['items']])
        self.assertEqual(self.request(b, 'rooms/' + room_id + '/invite', {})[0], 403)
        _, voted = self.request(b, 'rooms/' + room_id + '/vote', {'version': 0, 'city': '大同', 'selected': True})
        self.assertEqual(voted['votes'][0]['count'], 1)
        self.assertEqual(self.request(a, 'rooms/' + room_id + '/task', {'version': 0, 'title': '核对返程'})[0], 409)
        _, tasked = self.request(a, 'rooms/' + room_id + '/task', {'version': voted['version'], 'title': '核对返程'})
        task_id = tasked['tasks'][0]['id']
        _, claimed = self.request(b, 'rooms/' + room_id + '/task', {'version': tasked['version'], 'id': task_id, 'claim': True})
        self.assertTrue(claimed['tasks'][0]['mine'])
        _, choice = self.request(a, 'rooms/' + room_id + '/match', {'version': claimed['version'], 'cities': ['大同']})
        _, choice = self.request(a, 'rooms/' + room_id + '/match', {'version': choice['version'], 'ready': True})
        self.assertFalse(choice['match']['revealed'])
        _, choice = self.request(b, 'rooms/' + room_id + '/match', {'version': choice['version'], 'cities': ['大同','平遥']})
        self.assertEqual(choice['match']['common'], [])
        _, choice = self.request(b, 'rooms/' + room_id + '/match', {'version': choice['version'], 'ready': True})
        self.assertTrue(choice['match']['revealed'])
        self.assertEqual(choice['match']['common'], ['大同'])
        self.assertEqual(choice['match']['overlap'], 50)
        self.assertEqual(self.request(a, 'journal/draft', {'trip_id': rid})[0], 400)
        _, note = self.request(a, 'records', {'kind': 'note', 'data': {'title': '城墙边', 'text': '坐了一会儿', 'city': '大同', 'tripId': rid}})
        _, draft = self.request(a, 'journal/draft', {'trip_id': rid, 'moment': '日落'})
        self.assertIn('坐了一会儿', draft['text'])
        self.assertEqual(draft['sources'], 1)
        self.assertEqual(self.request(b, 'journal/draft', {'trip_id': rid})[0], 400)
        self.request(b, 'rooms/' + room_id + '/leave', {})
        self.assertNotIn(rid, [r['id'] for r in self.request(b, 'records')[1]['items']])
        self.request(a, 'records/' + note['id'], method='DELETE')
        _, letter = self.request(a, 'records', {'kind': 'letter', 'data': {'title': '半封信', 'text': '你好'}, 'publish': True})
        self.assertEqual(letter['visibility'], 'pending')
        self.assertNotIn(letter['id'], [r['id'] for r in self.request(b, 'feed')[1]['items']])
        self.assertEqual(self.request(a, 'moderate', {'id': letter['id'], 'approve': True})[0], 403)
        admin_headers = {'X-Admin-Key': 'bird-test-admin'}
        self.assertEqual(self.request(a, 'moderate', {'id': letter['id'], 'approve': True}, headers=admin_headers)[0], 200)
        self.assertIn(letter['id'], [r['id'] for r in self.request(b, 'feed')[1]['items']])
        self.assertEqual(self.request(b, 'social/action', {'record_id': letter['id'], 'action': 'reply', 'text': '匿名续写'})[0], 200)
        self.assertEqual(self.request(a, 'social/mine')[1]['items'][0]['response']['text'], '匿名续写')
        self.assertEqual(self.request(b, 'social/action', {'record_id': letter['id'], 'action': 'leave'})[0], 200)
        self.assertEqual(self.request(a, 'social/mine')[1]['items'], [])
        for kind in ['request','activity']:
            content = {'title': '相遇测试', 'city': '大同', 'text': '公共场所', 'expiresAt': time.time()+3600}
            _, post = self.request(a, 'records', {'kind': kind, 'data': content, 'publish': True})
            self.request(a, 'moderate', {'id': post['id'], 'approve': True}, headers=admin_headers)
            action = 'claim' if kind=='request' else 'join'
            self.assertEqual(self.request(b, 'social/action', {'record_id': post['id'], 'action': action})[0], 200)
            if kind == 'request':
                self.assertEqual(self.request(b, 'social/action', {'record_id':post['id'], 'action':'complete', 'text':'替你看到了这棵树'})[0], 200)
                self.assertTrue(self.request(a, 'social/mine')[1]['items'][0]['response']['completed'])
            else:
                content['expiresAt'] = time.time()-5
                self.request(a, 'records/'+post['id'], {'data':content,'publish':True}, 'PATCH')
                self.request(a, 'moderate', {'id':post['id'],'approve':True}, headers=admin_headers)
                self.assertNotIn(post['id'], [r['recordId'] for r in self.request(b, 'social/mine')[1]['items']])
            self.request(a, 'records/'+post['id'], method='DELETE')
        _, report = self.request(b, 'reports', {'record_id': letter['id'], 'reason': '测试举报处理'})
        _, pending = self.request(a, 'admin/review', headers=admin_headers)
        report_id = pending['reports'][0]['id']
        self.assertEqual(self.request(a, 'admin/resolve', {'id': report_id, 'hide': True}, headers=admin_headers)[0], 200)
        self.assertNotIn(letter['id'], [r['id'] for r in self.request(b, 'feed')[1]['items']])
        self.assertGreater(len(self.request(a, 'reading?city=大同')[1].get('books', [])), 0)
        self.assertEqual(self.request(a, 'profile/aesthetic', {'seen': 19, 'likes': ['大同']})[0], 400)
        _, portrait = self.request(a, 'profile/aesthetic', {'seen': 20, 'likes': ['大同', '平遥']})
        self.assertEqual(portrait['mode'], 'local')
        self.assertTrue(portrait['tags'])
        _, expired = self.request(a, 'records', {'kind': 'note', 'data': {'title': '定时删除测试', 'text': '测试', 'deleteAfter': time.time()-1}})
        self.assertEqual(self.request(a, 'records/'+expired['id'])[0], 404)
        _, response = self.request(a, 'agent/chat', {'message': '想去大同看古建', 'cities': ['大同']})
        self.assertIn('answer', response)
        self.assertEqual(response['evidence'][0]['destination']['city'], '大同')
        self.assertIn('2026', response['answer'])
        self.assertEqual(len(self.request(a, 'agent/messages')[1]['items']), 2)
        self.assertEqual(self.request(b, 'agent/messages')[1]['items'], [])
        self.assertEqual(self.request(a, 'records/' + rid, method='DELETE')[0], 200)
        self.assertEqual(self.request(a, 'records/' + letter['id'], method='DELETE')[0], 200)
        self.assertEqual(self.request(a, 'auth/logout', {})[0], 200)
        self.assertEqual(self.request(a, 'records')[0], 401)


if __name__ == '__main__':
    unittest.main()
