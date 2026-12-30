"""逐野本地应用服务。Python 3.10+，仅使用标准库。"""
import hashlib
import hmac
import importlib.util
import json
import os
import re
import secrets
import sqlite3
import socket
import time
import urllib.request
import urllib.error
from contextlib import contextmanager
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer as BaseHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs


class ThreadingHTTPServer(BaseHTTPServer):
    # Windows SO_REUSEADDR can bind a second process onto a live listener.
    # Use exclusive ownership so the launcher can reliably choose another port.
    allow_reuse_address = False
    last_cleanup = 0

    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def service_actions(self):
        if time.time() - self.last_cleanup >= 60:
            self.last_cleanup = time.time()
            with database() as con:
                cleanup_records(con)

ROOT = Path(__file__).resolve().parents[1]
def load_environment():
    config = ROOT / '.env'
    if config.exists():
        for line in config.read_text(encoding='utf-8-sig').splitlines():
            if line.strip() and not line.lstrip().startswith('#') and '=' in line:
                name, value = line.split('=', 1)
                if re.fullmatch(r'BIRD_[A-Z_]+', name.strip()):
                    os.environ.setdefault(name.strip(), value.strip().strip('"').strip("'"))


load_environment()
DB = Path(os.environ.get('BIRD_DB', ROOT / 'runtime/bird.sqlite3'))
spec = importlib.util.spec_from_file_location('bird_tools', ROOT / 'mcp/core.py')
tools = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tools)


@contextmanager
def database():
    con = sqlite3.connect(DB, timeout=15)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA foreign_keys=ON')
    try:
        with con:
            yield con
    finally:
        con.close()


def initialize():
    DB.parent.mkdir(parents=True, exist_ok=True)
    with database() as con:
        con.executescript('''
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT UNIQUE,password TEXT,salt TEXT,profile TEXT DEFAULT '{}');
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires REAL);
        CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),kind TEXT,data TEXT,visibility TEXT DEFAULT 'private',created REAL,updated REAL);
        CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),conversation TEXT,role TEXT,content TEXT,created REAL);
        CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),record_id TEXT,reason TEXT,created REAL);
        CREATE TABLE IF NOT EXISTS blocks(user_id TEXT,blocked_id TEXT,PRIMARY KEY(user_id,blocked_id));
        CREATE TABLE IF NOT EXISTS report_resolutions(report_id TEXT PRIMARY KEY,action TEXT,created REAL);
        CREATE INDEX IF NOT EXISTS records_owner ON records(user_id,kind);
        CREATE INDEX IF NOT EXISTS messages_owner ON messages(user_id,conversation,created);
        ''')
        from community import initialize as initialize_community
        initialize_community(con)


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 260000).hex()


def catalog():
    text = (ROOT / 'dev/assets/travel-data.js').read_text(encoding='utf-8')
    return json.loads(text.split('=', 1)[1].strip().rstrip(';'))


CATALOG = catalog()
KINDS = {'favorite', 'trip', 'note', 'wish', 'letter', 'bottle', 'request', 'activity', 'observation', 'relay', 'artwork', 'review', 'book', 'story'}
PUBLIC_KINDS = {'letter', 'bottle', 'request', 'activity', 'relay'}


def validate_content(data):
    if not isinstance(data, dict):
        raise ValueError('内容需为对象')
    if data.get('status') == 'ready' and 'stops' in data:
        from journey_rules import evaluate
        if not data['stops'] or not evaluate(data)['canFinalize']:
            raise ValueError('计划仍有时间或预算冲突')
    if data.get('startDate') and data.get('endDate'):
        from datetime import datetime
        if datetime.fromisoformat(data['endDate']) <= datetime.fromisoformat(data['startDate']):
            raise ValueError('活动结束时间应晚于开始时间')
    for field in ['releaseAt', 'expiresAt', 'deleteAfter', 'expense', 'budget']:
        if data.get(field) not in (None, ''):
            import math
            value = float(data[field])
            if not math.isfinite(value) or value < 0:
                raise ValueError('日期与金额应为有效的非负数字')
    image = data.get('image')
    if image and (not isinstance(image, str) or len(image)>1300000 or not re.fullmatch(r'data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+', image)):
        raise ValueError('图片格式或压缩后的大小不符合要求')


def cleanup_records(con):
    con.execute("DELETE FROM records WHERE json_extract(data,'$.deleteAfter') IS NOT NULL AND CAST(json_extract(data,'$.deleteAfter') AS REAL)>0 AND CAST(json_extract(data,'$.deleteAfter') AS REAL)<=?", (time.time(),))


def retrieve(message, selected=None):
    names = [n for n in tools.list_cities() if n in message]
    for n in selected or []:
        if n in tools.list_cities() and n not in names:
            names.append(n)
    if not names:
        terms = [x for x in re.split(r'[，。！？、\s]+', message) if x]
        keywords = {'海': ['海', '滨海'], '古建': ['古建', '寺', '古城'], '花': ['花'], '吃': ['美食', '面'], '山': ['山']}
        terms += [v for k, vs in keywords.items() if k in message for v in vs]
        scored = []
        for e in CATALOG['entries']:
            corpus = json.dumps(e, ensure_ascii=False)
            score = sum(1 for t in terms if t in corpus)
            if score:
                scored.append((score, e['name']))
        names = [n for _, n in sorted(scored, reverse=True)[:3]]
    return [{'destination': tools.query_destination(n), 'trains': tools.query_trains(n)} for n in names[:4]]


def agent_answer(message, selected, history):
    evidence = retrieve(message, selected)
    trace = [{'tool': 'query_destination + query_trains', 'city': e['destination']['city']} for e in evidence]
    key = os.environ.get('BIRD_MODEL_KEY')
    model = os.environ.get('BIRD_MODEL', 'gpt-4.1-mini')
    if key:
        from agent_runtime import complete
        result = complete(message, history, evidence, tools)
        result['trace'] = trace + result['trace']
        return result
    if not evidence:
        answer = '我是飞鸟。当前使用本地资料检索。告诉我一个城市，或试试“想看海”“周末看古建”。我会核对已有目的地与静态车次。你也可以补充预算和最晚到家时间。'
    else:
        parts = ['根据本地资料，可以先看看这些地方。当前回答来自资料检索，尚未调用语言模型。']
        for e in evidence:
            d, t = e['destination'], e['trains']
            available = [p for p in t.get('plans', []) if p['available']]
            parts.append(d['city'] + ' · ' + d['reason'] + '\n可以关注 ' + str(d.get('sights', '')))
            if available:
                p = available[0]
                parts.append(f"表内参考 {p['train']}，{p['origin']} {p['depart']} → {p['destination']} {p['arrive']}，¥{p['price_cny']}。")
        parts.append(tools.STATIC_DISCLAIMER + '\n接驳、住宿与当前开放情况需要另行确认。行程中可以留一段空白，再按你最想保留的体验安排。')
        answer = '\n\n'.join(parts)
    return {'answer': answer, 'mode': 'local', 'evidence': evidence, 'trace': trace}


class Handler(BaseHTTPRequestHandler):
    server_version = 'Bird/1.0'

    def log_message(self, fmt, *args):
        pass

    def respond(self, data, status=200, cookie=None):
        body = json.dumps(data, ensure_ascii=False).encode()
        connection = getattr(self, '_api_connection', None)
        if connection is not None:
            if status < 400:
                connection.commit()
            else:
                connection.rollback()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if cookie:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(body)

    def user(self, con, required=True):
        cookies = dict(x.strip().split('=', 1) for x in self.headers.get('Cookie', '').split(';') if '=' in x)
        raw = cookies.get('bird_session', '')
        hashed = hashlib.sha256(raw.encode()).hexdigest()
        u = con.execute('SELECT users.* FROM users JOIN sessions ON users.id=sessions.user_id WHERE sessions.token=? AND sessions.expires>?', (hashed, time.time())).fetchone()
        if required and not u:
            raise PermissionError('请先登录后保存到你的私人空间。')
        return u

    def do_GET(self):
        self.dispatch('GET')

    def do_POST(self):
        self.dispatch('POST')

    def do_PATCH(self):
        self.dispatch('PATCH')

    def do_DELETE(self):
        self.dispatch('DELETE')

    def dispatch(self, method):
        try:
            path = urlparse(self.path).path
            if not path.startswith('/api/'):
                if method != 'GET':
                    return self.respond({'error': '不支持该方法'}, 405)
                return self.static(path)
            data = {}
            if method != 'GET':
                origin = self.headers.get('Origin')
                if origin and urlparse(origin).netloc != self.headers.get('Host'):
                    return self.respond({'error': '请求来源不匹配'}, 403)
                length = int(self.headers.get('Content-Length', '0'))
                if length > 2_000_000:
                    return self.respond({'error': '内容超过2MB，请使用较小图片。'}, 413)
                data = json.loads(self.rfile.read(length) or b'{}')
                if not isinstance(data, dict):
                    raise ValueError('请求需为JSON对象')
            with database() as con:
                cleanup_records(con)
                # Finish housekeeping before a potentially slow model request.
                con.commit()
                self._api_connection = con
                try:
                    self.api(con, method, path, data, parse_qs(urlparse(self.path).query))
                finally:
                    self._api_connection = None
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return
        except PermissionError as e:
            self.respond({'error': str(e)}, 401)
        except (ValueError, TypeError, KeyError) as e:
            self.respond({'error': str(e)}, 400)
        except sqlite3.IntegrityError:
            self.respond({'error': '该用户名已存在'}, 409)
        except Exception:
            self.respond({'error': '服务器处理失败，请稍后重试。'}, 500)

    def api(self, con, method, path, data, query):
        if path == '/api/journey/photo-cards':
            from photo_cards import handle
            return handle(self, con, method, data)
        if path.startswith('/api/account/'):
            from account_api import handle
            return handle(self, con, method, path, data)
        if path.startswith('/api/maps/'):
            from map_services import handle
            return handle(self, con, method, path, data)
        if path == '/api/journey/recommend' and method == 'POST':
            from journey_planning import recommend
            return self.respond(recommend(data, CATALOG, tools))
        if path == '/api/knowledge' or path.startswith('/api/admin/knowledge'):
            from knowledge import handle
            return handle(self, con, method, path, data, query)
        if path == '/api/media' or path.startswith('/api/media/'):
            from private_media import handle
            return handle(self, con, self.user(con)['id'], method, path, data)
        if path=='/api/shared-service':
            from shared_gateway import configure
            return configure(self, con, self.user(con)['id'], method, data)
        if path.startswith('/api/collaboration'):
            from shared_gateway import forward, connection
            uid=self.user(con)['id']
            if connection(con,uid):
                return forward(self,con,uid,method,path,data)
            from collaboration_v2 import handle
            return handle(self, con, uid, method, path, data)
        if path.startswith('/api/journey/'):
            from journey_api import handle
            return handle(self, con, self.user(con)['id'], method, path, data)
        if path == '/api/health':
            return self.respond({'ok': True, 'cities': len(CATALOG['entries']), 'agent': 'model' if os.environ.get('BIRD_MODEL_KEY') else 'local'})
        if path == '/api/cities' and method == 'GET':
            return self.respond(CATALOG)
        if path == '/api/destination' and method == 'GET':
            city = query.get('city', [''])[0]
            return self.respond({'destination': tools.query_destination(city), 'trains': tools.query_trains(city)})
        if path == '/api/reading' and method == 'GET':
            source = (ROOT / '逐野理念原稿/01 好奇心、阅读与联结.md').read_text(encoding='utf-8')
            books = [{'title': title, 'author': author.strip(), 'reason': reason.strip()} for title, author, reason in re.findall(r'\| 《([^》]+)》 \| ([^|]+) \| ([^|]+) \|', source)]
            city = query.get('city', [''])[0]
            entry = next((c for c in CATALOG['entries'] if c['name'] == city), {})
            keywords = list(entry.get('tags', [])) + [city]
            books.sort(key=lambda b: sum(k in b['reason'] for k in keywords if k), reverse=True)
            return self.respond({'books': books, 'source': '逐野理念原稿 · 好奇心、阅读与联结', 'question': '抵达后，你想带着书中的哪个问题观察这座城市？'})
        if path in ('/api/auth/register', '/api/auth/login') and method == 'POST':
            username, password = str(data.get('username', '')).strip(), str(data.get('password', ''))
            if not 2 <= len(username) <= 40 or not 10 <= len(password) <= 200:
                raise ValueError('用户名需2—40字，密码需10—200字。')
            if path.endswith('register'):
                uid, salt = secrets.token_hex(16), secrets.token_hex(16)
                con.execute('INSERT INTO users(id,username,password,salt) VALUES(?,?,?,?)', (uid, username, password_hash(password, salt), salt))
            else:
                u = con.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
                if not u or not hmac.compare_digest(u['password'], password_hash(password, u['salt'])):
                    return self.respond({'error': '用户名或密码错误'}, 401)
                uid = u['id']
            token = secrets.token_urlsafe(40)
            con.execute('INSERT INTO sessions VALUES(?,?,?)', (hashlib.sha256(token.encode()).hexdigest(), uid, time.time() + 7 * 86400))
            return self.respond({'id': uid, 'username': username}, cookie=f'bird_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800' + ('; Secure' if os.environ.get('BIRD_SECURE_COOKIE') == '1' else ''))
        if path == '/api/auth/logout' and method == 'POST':
            u = self.user(con)
            con.execute('DELETE FROM sessions WHERE user_id=?', (u['id'],))
            return self.respond({'ok': True}, cookie='bird_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
        if path == '/api/me':
            u = self.user(con, False)
            if not u:
                return self.respond({'user': None})
            if method == 'PATCH':
                con.execute('UPDATE users SET profile=? WHERE id=?', (json.dumps(data, ensure_ascii=False), u['id']))
                profile = data
            else:
                profile = json.loads(u['profile'])
            return self.respond({'user': {'id': u['id'], 'username': u['username'], 'profile': profile}})
        if path == '/api/feed' and method == 'GET':
            from community import expire_social
            expire_social(con)
            u = self.user(con, False)
            rows = con.execute("SELECT * FROM records WHERE visibility='public' ORDER BY created DESC LIMIT 100").fetchall()
            blocked = {r[0] for r in con.execute('SELECT blocked_id FROM blocks WHERE user_id=?', (u['id'],))} if u else set()
            items = [self.record(r) for r in rows if hashlib.sha256(r['user_id'].encode()).hexdigest()[:12] not in blocked]
            city = query.get('city', [''])[0]
            now = time.time()
            items = [r for r in items if (not city or r['data'].get('city') == city) and float(r['data'].get('releaseAt') or 0) <= now and (not r['data'].get('expiresAt') or float(r['data']['expiresAt']) > now)]
            for item in items:
                item['participants'] = con.execute('SELECT COUNT(*) FROM social_links WHERE record_id=?', (item['id'],)).fetchone()[0]
                item['joined'] = bool(u and con.execute('SELECT 1 FROM social_links WHERE record_id=? AND user_id=?', (item['id'],u['id'])).fetchone())
                item['own'] = bool(u and item['author'] == hashlib.sha256(u['id'].encode()).hexdigest()[:12])
                item['data'].pop('latitude', None)
                item['data'].pop('longitude', None)
            return self.respond({'items': items})
        u = self.user(con)
        uid = u['id']
        if path == '/api/profile/aesthetic' and method == 'POST':
            likes = data.get('likes', [])
            if not isinstance(likes, list) or len(likes)>102 or int(data.get('seen',0))<20:
                raise ValueError('翻过20张卡片后再整理这次心动偏好')
            evidence = [c for name in likes for c in CATALOG['entries'] if c['name']==name]
            counts = {}
            for entry in evidence:
                for tag in entry.get('tags',[]):
                    counts[tag] = counts.get(tag,0)+1
            tags = sorted(counts,key=counts.get,reverse=True)[:3]
            text = '在这几次选择中，你偏爱'+ '、'.join(tags)+'。这只是此刻的心动，下次也可以完全不同。' if tags else '还没有明显的共同偏好。可以继续凭感觉看看世界。'
            mode = 'local'
            if evidence and os.environ.get('BIRD_MODEL_KEY'):
                from agent_runtime import complete
                r = complete('请依据以下用户主动心动的城市与主题标签，用不超过100字整理三个旅行审美偏好。只谈本次选择，不推断身份或心理，不替用户下定义。\n'+json.dumps([{'city':e['name'],'tags':e['tags']} for e in evidence],ensure_ascii=False),[],[],tools,max_rounds=0)
                text,mode = r['answer'],'model'
            portrait = {'profile':text,'tags':tags,'seen':int(data['seen']),'mode':mode}
            latest = json.loads(con.execute('SELECT profile FROM users WHERE id=?',(uid,)).fetchone()[0])
            latest['aesthetic'] = portrait
            con.execute('UPDATE users SET profile=? WHERE id=?',(json.dumps(latest,ensure_ascii=False),uid))
            return self.respond(portrait)
        if path.startswith('/api/social/'):
            from community import social
            return social(self, con, uid, method, path, data)
        if path == '/api/admin/review' and method == 'GET':
            admin = os.environ.get('BIRD_ADMIN_KEY')
            if not admin or not hmac.compare_digest(self.headers.get('X-Admin-Key', ''), admin):
                return self.respond({'error': '需要审核管理员权限'}, 403)
            pending = con.execute("SELECT * FROM records WHERE visibility='pending' ORDER BY created LIMIT 100").fetchall()
            reports = con.execute('SELECT r.id,r.record_id,r.reason,r.created FROM reports r LEFT JOIN report_resolutions x ON r.id=x.report_id WHERE x.report_id IS NULL ORDER BY r.created LIMIT 100').fetchall()
            return self.respond({'pending': [self.record(r) for r in pending], 'reports': [dict(r) for r in reports]})
        if path == '/api/admin/resolve' and method == 'POST':
            admin = os.environ.get('BIRD_ADMIN_KEY')
            if not admin or not hmac.compare_digest(self.headers.get('X-Admin-Key', ''), admin):
                return self.respond({'error': '需要审核管理员权限'}, 403)
            report = con.execute('SELECT * FROM reports WHERE id=?', (data.get('id'),)).fetchone()
            if not report:
                raise ValueError('举报不存在')
            action = 'hide' if data.get('hide') else 'dismiss'
            if action == 'hide':
                con.execute("UPDATE records SET visibility='private' WHERE id=?", (report['record_id'],))
            con.execute('INSERT OR REPLACE INTO report_resolutions VALUES(?,?,?)', (report['id'], action, time.time()))
            return self.respond({'ok': True})
        if path.startswith('/api/rooms'):
            from community import handle
            return handle(self, con, uid, method, path, data, query)
        if path == '/api/journal/draft' and method == 'POST':
            from community import journal
            draft = journal(con, uid, data)
            if data.get('use_model') and os.environ.get('BIRD_MODEL_KEY'):
                from agent_runtime import complete
                result = complete('请将以下真实记录整理成一篇第一人称旅行短文。只能改写给定经历，不能添加地点、事件、天气、人物或感受。保留留白，不要写夸张总结。\n'+draft['text'], [], [], tools, max_rounds=0)
                draft['text'] = result['answer']
                draft['mode'] = 'model'
            return self.respond(draft)
        if path == '/api/agent/vision' and method == 'POST':
            if not os.environ.get('BIRD_MODEL_KEY'):
                raise ValueError('图像问答需要配置模型服务')
            image = str(data.get('image', ''))
            if len(image) > 1300000 or not re.fullmatch(r'data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+', image):
                raise ValueError('请选择900KB以内的PNG、JPEG或WebP图片')
            prompt = str(data.get('message', '请描述眼前可见的事物。'))[:4000]
            style = str(data.get('style', '当地朋友'))[:30]
            from agent_runtime import complete
            return self.respond(complete('请以'+style+'的方式回答。依据图片可见内容说明，不确定的年代、品种和地点明确表示不确定。若用户寻找相似目的地，先描述图像场景，再查询目的地工具核对候选城市。用户问题\n'+prompt, [], [], tools, max_rounds=2, image=image))
        if path == '/api/planning/compare' and method == 'POST':
            from planning import optimize
            return self.respond(optimize(data, CATALOG, tools))
        if path == '/api/records':
            if method == 'GET':
                rows = con.execute('SELECT * FROM records WHERE user_id=? OR id IN (SELECT r.trip_id FROM rooms r JOIN room_members m ON r.id=m.room_id WHERE m.user_id=?) ORDER BY updated DESC', (uid, uid)).fetchall()
                return self.respond({'items': [self.record(r) for r in rows]})
            if method == 'POST':
                kind = data.get('kind')
                if kind not in KINDS or not isinstance(data.get('data'), dict):
                    raise ValueError('未知记录类型或内容格式')
                validate_content(data['data'])
                visibility = 'pending' if data.get('publish') and kind in PUBLIC_KINDS else 'private'
                rid, now = secrets.token_hex(16), time.time()
                con.execute('INSERT INTO records VALUES(?,?,?,?,?,?,?)', (rid, uid, kind, json.dumps(data['data'], ensure_ascii=False), visibility, now, now))
                return self.respond({'id': rid, 'visibility': visibility}, 201)
        match = re.fullmatch(r'/api/records/([a-f0-9]{32})', path)
        if match:
            rid = match[1]
            row = con.execute('SELECT * FROM records WHERE id=? AND user_id=?', (rid, uid)).fetchone()
            if not row:
                return self.respond({'error': '记录不存在'}, 404)
            if method == 'DELETE':
                con.execute('DELETE FROM records WHERE id=? AND user_id=?', (rid, uid))
            elif method == 'PATCH':
                content = data.get('data')
                if not isinstance(content, dict):
                    raise ValueError('内容需为对象')
                validate_content(content)
                if row['kind'] == 'trip' and content.get('stops') and content.get('status') == 'ready':
                    from journey_rules import evaluate
                    result = evaluate(content)
                    if not result['canFinalize']:
                        return self.respond({'error': '计划仍有时间或预算冲突', 'conflicts': result['conflicts']}, 409)
                # 修改已发布内容后重新进入审核。
                visibility = 'pending' if data.get('publish') and row['kind'] in PUBLIC_KINDS else 'private'
                con.execute('UPDATE records SET data=?,visibility=?,updated=? WHERE id=?', (json.dumps(content, ensure_ascii=False), visibility, time.time(), rid))
            else:
                return self.respond(self.record(row))
            return self.respond({'ok': True})
        if path == '/api/reports' and method == 'POST':
            con.execute('INSERT INTO reports VALUES(?,?,?,?,?)', (secrets.token_hex(16), uid, data.get('record_id'), str(data.get('reason', ''))[:2000], time.time()))
            return self.respond({'ok': True}, 201)
        if path == '/api/blocks' and method == 'POST':
            con.execute('INSERT OR IGNORE INTO blocks VALUES(?,?)', (uid, str(data.get('user_id', ''))))
            return self.respond({'ok': True})
        if path == '/api/moderate' and method == 'POST':
            admin = os.environ.get('BIRD_ADMIN_KEY')
            if not admin or not hmac.compare_digest(self.headers.get('X-Admin-Key', ''), admin):
                return self.respond({'error': '需要审核管理员权限'}, 403)
            visibility = 'public' if data.get('approve') else 'private'
            con.execute("UPDATE records SET visibility=? WHERE id=? AND visibility='pending'", (visibility, data.get('id')))
            return self.respond({'ok': True})
        if path == '/api/agent/messages' and method == 'GET':
            conversation = query.get('conversation', ['default'])[0]
            rows = con.execute('SELECT role,content,created FROM messages WHERE user_id=? AND conversation=? ORDER BY created LIMIT 200', (uid, conversation)).fetchall()
            return self.respond({'items': [dict(r) for r in rows]})
        if path == '/api/agent/chat' and method == 'POST':
            message = str(data.get('message', '')).strip()
            if not message or len(message) > 12000:
                raise ValueError('请输入1—12000字的问题')
            conversation = str(data.get('conversation', 'default'))[:100]
            rows = con.execute('SELECT role,content FROM messages WHERE user_id=? AND conversation=? ORDER BY created DESC LIMIT 10', (uid, conversation)).fetchall()
            result = agent_answer(message, data.get('cities', []), [dict(r) for r in reversed(rows)])
            for role, content in [('user', message), ('assistant', result['answer'])]:
                con.execute('INSERT INTO messages VALUES(?,?,?,?,?,?)', (secrets.token_hex(16), uid, conversation, role, content, time.time()))
            return self.respond(result)
        return self.respond({'error': '接口不存在'}, 404)

    @staticmethod
    def record(row):
        return {'id': row['id'], 'author': hashlib.sha256(row['user_id'].encode()).hexdigest()[:12], 'kind': row['kind'], 'data': json.loads(row['data']), 'visibility': row['visibility'], 'created': row['created'], 'updated': row['updated']}

    def static(self, path):
        from urllib.parse import unquote
        path = unquote(path)
        relative = 'dev/bird/index.html' if path == '/' else path.lstrip('/')
        allowed = relative.startswith(('dev/', 'v2/'))
        target = (ROOT / relative).resolve()
        if not allowed or not target.is_relative_to(ROOT) or not target.is_file() or target.suffix.lower() not in {'.html', '.js', '.css', '.json', '.svg', '.png', '.jpg', '.webp', '.woff2'}:
            return self.respond({'error': '文件不存在'}, 404)
        import mimetypes
        content = target.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', (mimetypes.guess_type(target)[0] or 'application/octet-stream') + ('; charset=utf-8' if target.suffix in {'.html', '.css', '.js', '.json'} else ''))
        self.send_header('Content-Length', str(len(content)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(content)


if __name__ == '__main__':
    initialize()
    host, port = os.environ.get('BIRD_HOST', '127.0.0.1'), int(os.environ.get('BIRD_PORT', '8787'))
    http = ThreadingHTTPServer((host, port), Handler)
    print(f'Bird ready at http://{host}:{port}', flush=True)
    http.serve_forever()
