"""Explicitly invited trip collaboration and private journal drafts."""
import hashlib
import json
import secrets
import time


def initialize(con):
    con.executescript('''
    CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY,trip_id TEXT UNIQUE REFERENCES records(id) ON DELETE CASCADE,owner_id TEXT REFERENCES users(id),invite_hash TEXT,expires REAL,version INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS room_members(room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,user_id TEXT REFERENCES users(id),joined REAL,PRIMARY KEY(room_id,user_id));
    CREATE TABLE IF NOT EXISTS room_tasks(id TEXT PRIMARY KEY,room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,title TEXT,claimed_by TEXT,done INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS room_votes(room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,user_id TEXT,city TEXT,PRIMARY KEY(room_id,user_id,city));
    CREATE TABLE IF NOT EXISTS room_comments(id TEXT PRIMARY KEY,room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,user_id TEXT,text TEXT,created REAL);
    CREATE TABLE IF NOT EXISTS match_picks(room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,user_id TEXT,city TEXT,PRIMARY KEY(room_id,user_id,city));
    CREATE TABLE IF NOT EXISTS match_ready(room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE,user_id TEXT,PRIMARY KEY(room_id,user_id));
    CREATE TABLE IF NOT EXISTS social_links(record_id TEXT REFERENCES records(id) ON DELETE CASCADE,user_id TEXT REFERENCES users(id),role TEXT,data TEXT DEFAULT '{}',created REAL,PRIMARY KEY(record_id,user_id));
    ''')


def member(con, room_id, uid):
    room = con.execute('SELECT r.* FROM rooms r JOIN room_members m ON r.id=m.room_id WHERE r.id=? AND m.user_id=?', (room_id, uid)).fetchone()
    if not room:
        raise PermissionError('你还没有加入这个筹备室，或已经离开。')
    return room


def view(con, room, uid):
    members = con.execute('SELECT u.id,u.username FROM users u JOIN room_members m ON u.id=m.user_id WHERE m.room_id=? ORDER BY m.joined', (room['id'],)).fetchall()
    aliases = {r['id']: r['username'] for r in members}
    tasks = [dict(r) for r in con.execute('SELECT * FROM room_tasks WHERE room_id=?', (room['id'],))]
    for t in tasks:
        t['claimName'] = aliases.get(t['claimed_by'], '')
        t['mine'] = t['claimed_by'] == uid
        t.pop('claimed_by', None)
    votes = [dict(r) for r in con.execute('SELECT city,COUNT(*) AS count FROM room_votes WHERE room_id=? GROUP BY city', (room['id'],))]
    mine = [r[0] for r in con.execute('SELECT city FROM room_votes WHERE room_id=? AND user_id=?', (room['id'], uid))]
    comments = [{'id': r['id'], 'name': aliases.get(r['user_id'], '已离开的同伴'), 'text': r['text'], 'created': r['created']} for r in con.execute('SELECT * FROM room_comments WHERE room_id=? ORDER BY created DESC LIMIT 100', (room['id'],))]
    active = set(aliases)
    ready = {r[0] for r in con.execute('SELECT user_id FROM match_ready WHERE room_id=?', (room['id'],))} & active
    revealed = len(active) >= 2 and ready == active
    picks = {person: {r[0] for r in con.execute('SELECT city FROM match_picks WHERE room_id=? AND user_id=?', (room['id'], person))} for person in active}
    common = set.intersection(*picks.values()) if revealed else set()
    union = set.union(*picks.values()) if revealed else set()
    match = {'ready': uid in ready, 'readyCount': len(ready), 'revealed': revealed, 'mine': sorted(picks.get(uid, set())), 'common': sorted(common), 'overlap': round(len(common)/len(union)*100) if union else 0}
    return {'id': room['id'], 'tripId': room['trip_id'], 'owner': room['owner_id'] == uid, 'version': room['version'], 'members': [r['username'] for r in members], 'tasks': tasks, 'votes': votes, 'myVotes': mine, 'comments': comments, 'match': match}


def handle(handler, con, uid, method, path, data, query):
    if path == '/api/rooms' and method == 'GET':
        rows = con.execute('SELECT r.* FROM rooms r JOIN room_members m ON r.id=m.room_id WHERE m.user_id=?', (uid,)).fetchall()
        return handler.respond({'items': [view(con, r, uid) for r in rows]})
    if path == '/api/rooms' and method == 'POST':
        trip = con.execute("SELECT * FROM records WHERE id=? AND user_id=? AND kind='trip'", (data.get('trip_id'), uid)).fetchone()
        if not trip:
            raise ValueError('请先选择自己创建的旅行计划')
        existing = con.execute('SELECT * FROM rooms WHERE trip_id=?', (trip['id'],)).fetchone()
        if existing:
            return handler.respond(view(con, existing, uid))
        rid = secrets.token_hex(16)
        con.execute('INSERT INTO rooms(id,trip_id,owner_id,expires) VALUES(?,?,?,?)', (rid, trip['id'], uid, 0))
        con.execute('INSERT INTO room_members VALUES(?,?,?)', (rid, uid, time.time()))
        return handler.respond(view(con, member(con, rid, uid), uid), 201)
    if path == '/api/rooms/join' and method == 'POST':
        token = str(data.get('token', ''))
        digest = hashlib.sha256(token.encode()).hexdigest()
        room = con.execute('SELECT * FROM rooms WHERE invite_hash=? AND expires>?', (digest, time.time())).fetchone()
        if not room:
            raise ValueError('邀请已失效，请让创建者重新生成邀请码')
        con.execute('INSERT OR IGNORE INTO room_members VALUES(?,?,?)', (room['id'], uid, time.time()))
        return handler.respond(view(con, room, uid))
    parts = path.strip('/').split('/')
    if len(parts) < 3 or parts[1] != 'rooms':
        return handler.respond({'error': '筹备室接口不存在'}, 404)
    room = member(con, parts[2], uid)
    if len(parts) == 3 and method == 'GET':
        return handler.respond(view(con, room, uid))
    action = parts[3] if len(parts) == 4 else ''
    if method != 'POST':
        return handler.respond({'error': '不支持该操作'}, 405)
    if action == 'invite':
        if room['owner_id'] != uid:
            return handler.respond({'error': '只有创建者能生成邀请'}, 403)
        token = secrets.token_urlsafe(24)
        con.execute('UPDATE rooms SET invite_hash=?,expires=? WHERE id=?', (hashlib.sha256(token.encode()).hexdigest(), time.time()+86400, room['id']))
        return handler.respond({'token': token, 'expiresIn': 86400})
    if action == 'leave':
        if room['owner_id'] == uid:
            con.execute('DELETE FROM rooms WHERE id=?', (room['id'],))
        else:
            con.execute('DELETE FROM room_members WHERE room_id=? AND user_id=?', (room['id'], uid))
            con.execute('DELETE FROM room_votes WHERE room_id=? AND user_id=?', (room['id'], uid))
            con.execute('DELETE FROM match_picks WHERE room_id=? AND user_id=?', (room['id'], uid))
            con.execute('DELETE FROM match_ready WHERE room_id=? AND user_id=?', (room['id'], uid))
        return handler.respond({'ok': True})
    version = data.get('version')
    changed = con.execute('UPDATE rooms SET version=version+1 WHERE id=? AND version=?', (room['id'], version)).rowcount
    if not changed:
        return handler.respond({'error': '同伴刚更新了筹备室，请刷新后重试。'}, 409)
    if action == 'match':
        if data.get('ready'):
            con.execute('INSERT OR IGNORE INTO match_ready VALUES(?,?)', (room['id'], uid))
        else:
            con.execute('DELETE FROM match_ready WHERE room_id=? AND user_id=?', (room['id'], uid))
            cities = data.get('cities', [])
            if not isinstance(cities, list) or len(cities) > 102:
                raise ValueError('请选择不超过102个地点')
            con.execute('DELETE FROM match_picks WHERE room_id=? AND user_id=?', (room['id'], uid))
            for city in set(str(c)[:80] for c in cities):
                con.execute('INSERT INTO match_picks VALUES(?,?,?)', (room['id'], uid, city))
    elif action == 'vote':
        city = str(data.get('city', ''))[:80]
        if data.get('selected'):
            con.execute('INSERT OR IGNORE INTO room_votes VALUES(?,?,?)', (room['id'], uid, city))
        else:
            con.execute('DELETE FROM room_votes WHERE room_id=? AND user_id=? AND city=?', (room['id'], uid, city))
    elif action == 'task':
        if data.get('id'):
            task = con.execute('SELECT * FROM room_tasks WHERE id=? AND room_id=?', (data['id'], room['id'])).fetchone()
            if not task:
                raise ValueError('任务不存在')
            if data.get('claim'):
                if task['claimed_by'] and task['claimed_by'] != uid:
                    raise ValueError('已有同伴认领这件事')
                con.execute('UPDATE room_tasks SET claimed_by=? WHERE id=?', (uid, task['id']))
            else:
                if task['claimed_by'] != uid:
                    raise PermissionError('只能更新自己认领的任务')
                con.execute('UPDATE room_tasks SET done=? WHERE id=?', (int(bool(data.get('done'))), task['id']))
        else:
            title = str(data.get('title', '')).strip()[:150]
            if not title: raise ValueError('请填写分工事项')
            con.execute('INSERT INTO room_tasks VALUES(?,?,?,?,0)', (secrets.token_hex(16), room['id'], title, None))
    elif action == 'comment':
        text = str(data.get('text', '')).strip()[:3000]
        if not text: raise ValueError('请写下一点想法')
        con.execute('INSERT INTO room_comments VALUES(?,?,?,?,?)', (secrets.token_hex(16), room['id'], uid, text, time.time()))
    else:
        raise ValueError('未知筹备室操作')
    return handler.respond(view(con, member(con, room['id'], uid), uid))


def journal(con, uid, data):
    trip_id = data.get('trip_id')
    trip = con.execute("SELECT * FROM records WHERE id=? AND user_id=? AND kind='trip'", (trip_id, uid)).fetchone()
    if not trip:
        raise ValueError('请选择自己的旅行记录')
    actual = []
    for r in con.execute("SELECT * FROM records WHERE user_id=? AND kind IN ('note','review','observation') ORDER BY created", (uid,)):
        item = json.loads(r['data'])
        if item.get('tripId') == trip_id and item.get('text'):
            actual.append({'title': item.get('title', ''), 'text': item['text'], 'city': item.get('city', '')})
    answers = {k: str(data.get(k, '')).strip()[:4000] for k in ['moment', 'photo', 'memory']}
    if not actual and not any(answers.values()):
        raise ValueError('先写下至少一段真实经历，飞鸟才有依据帮你整理')
    t = json.loads(trip['data'])
    sections = [t.get('title', '我的旅途'), '最想保留的瞬间\n'+answers['moment'] if answers['moment'] else '', '\n\n'.join(x['title']+'\n'+x['text'] for x in actual), '那张照片\n'+answers['photo'] if answers['photo'] else '', '如果只留一个记忆\n'+answers['memory'] if answers['memory'] else '']
    return {'text': '\n\n'.join(x for x in sections if x), 'sources': len(actual), 'tripId': trip_id, 'mode': 'records', 'answers': answers}


def social(handler, con, uid, method, path, data):
    expire_social(con)
    if path == '/api/social/mine' and method == 'GET':
        rows = con.execute('SELECT l.*,r.user_id AS owner,r.kind,r.data AS content FROM social_links l JOIN records r ON l.record_id=r.id WHERE l.user_id=? OR r.user_id=? ORDER BY l.created DESC', (uid, uid)).fetchall()
        return handler.respond({'items': [{'recordId': r['record_id'], 'kind': r['kind'], 'role': r['role'], 'mine': r['user_id']==uid, 'owner': r['owner']==uid, 'response': json.loads(r['data']), 'author': hashlib.sha256(r['user_id'].encode()).hexdigest()[:12], 'title': json.loads(r['content']).get('title', '')} for r in rows]})
    if path != '/api/social/action' or method != 'POST':
        return handler.respond({'error': '相遇接口不存在'}, 404)
    rid, action = data.get('record_id'), data.get('action')
    if action == 'leave':
        con.execute('DELETE FROM social_links WHERE record_id=? AND user_id=?', (rid, uid))
        return handler.respond({'ok': True})
    record = con.execute("SELECT * FROM records WHERE id=? AND visibility='public'", (rid,)).fetchone()
    if not record:
        raise ValueError('这条内容已经撤回或尚未公开')
    content = json.loads(record['data'])
    now = time.time()
    if float(content.get('releaseAt') or 0) > now or (content.get('expiresAt') and float(content['expiresAt']) <= now):
        con.execute('DELETE FROM social_links WHERE record_id=?', (rid,))
        return handler.respond({'error': '这次相遇尚未开始或已经结束，参与关系已解除。'}, 409)
    if uid == record['user_id']:
        raise ValueError('这是自己发布的内容，无需重复参与')
    sender, recipient = hashlib.sha256(uid.encode()).hexdigest()[:12], hashlib.sha256(record['user_id'].encode()).hexdigest()[:12]
    if con.execute('SELECT 1 FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)', (record['user_id'], sender, uid, recipient)).fetchone():
        raise ValueError('已设置屏蔽，双方不再接收彼此的回应')
    if action == 'join' and record['kind'] == 'activity':
        con.execute('INSERT OR IGNORE INTO social_links VALUES(?,?,?,?,?)', (rid, uid, 'participant', '{}', now))
    elif action == 'claim' and record['kind'] == 'request':
        changed = con.execute("INSERT OR IGNORE INTO social_links SELECT ?,?,'volunteer','{}',? WHERE NOT EXISTS(SELECT 1 FROM social_links WHERE record_id=? AND role='volunteer')", (rid, uid, now, rid)).rowcount
        if not changed:
            raise ValueError('已经有一位路人自愿接下这个委托')
    elif action == 'complete' and record['kind'] == 'request':
        link = con.execute("SELECT * FROM social_links WHERE record_id=? AND user_id=? AND role='volunteer'", (rid, uid)).fetchone()
        if not link:
            raise PermissionError('先自愿领取委托，才可以提交所见')
        text, image = str(data.get('text', '')).strip()[:4000], str(data.get('image', ''))
        if not text:
            raise ValueError('写下你替对方看到了什么')
        if image:
            import re
            if len(image)>1300000 or not re.fullmatch(r'data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+', image):
                raise ValueError('请上传900KB以内的PNG、JPEG或WebP照片')
        con.execute('UPDATE social_links SET data=? WHERE record_id=? AND user_id=?', (json.dumps({'text':text,'image':image,'completed':True},ensure_ascii=False), rid, uid))
    elif action == 'reply' and record['kind'] in {'letter','bottle','relay'}:
        text = str(data.get('text', '')).strip()[:4000]
        if not text:
            raise ValueError('写下想续写或回应的话')
        con.execute('INSERT OR REPLACE INTO social_links VALUES(?,?,?,?,?)', (rid, uid, 'reply', json.dumps({'text':text},ensure_ascii=False), now))
    else:
        raise ValueError('这条内容不支持这个操作')
    return handler.respond({'ok': True})


def expire_social(con):
    now = time.time()
    rows = con.execute("SELECT DISTINCT r.id,r.data FROM records r JOIN social_links l ON r.id=l.record_id WHERE r.kind='activity'").fetchall()
    for row in rows:
        end = json.loads(row['data']).get('expiresAt')
        if end and float(end) <= now:
            con.execute('DELETE FROM social_links WHERE record_id=?', (row['id'],))
