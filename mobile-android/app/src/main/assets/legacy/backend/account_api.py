"""Account operations affect only the authenticated local account."""
import hashlib
import hmac
import json
import re
import secrets


def handle(handler, con, method, path, data):
    user = handler.user(con)
    uid = user['id']
    if method != 'POST':
        return handler.respond({'error': '不支持该操作'}, 405)
    if path == '/api/account/profile':
        nickname = str(data.get('nickname', '')).strip()
        avatar = str(data.get('avatar', ''))
        if len(nickname) > 40:
            raise ValueError('昵称最多40字')
        if avatar:
            if not re.fullmatch(r'/api/media/[a-f0-9]{32}', avatar):
                raise ValueError('请选择自己的头像')
            has_media=con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='private_media'").fetchone()
            if not has_media or not con.execute('SELECT 1 FROM private_media WHERE id=? AND owner=?', (avatar.rsplit('/',1)[1],uid)).fetchone():
                raise PermissionError('头像不存在或无权使用')
        profile = json.loads(user['profile'])
        profile.update(nickname=nickname, avatar=avatar)
        con.execute('UPDATE users SET profile=? WHERE id=?',(json.dumps(profile,ensure_ascii=False),uid))
        return handler.respond({'ok':True,'profile':profile})
    if path not in ('/api/account/password','/api/account/delete'):
        return handler.respond({'error':'接口不存在'},404)
    from server import password_hash
    if not hmac.compare_digest(user['password'], password_hash(str(data.get('password','')),user['salt'])):
        raise ValueError('当前密码不正确')
    if path.endswith('/password'):
        password=str(data.get('newPassword',''))
        if not 10 <= len(password) <= 200:
            raise ValueError('新密码需10至200字')
        salt=secrets.token_hex(16)
        con.execute('UPDATE users SET password=?,salt=? WHERE id=?',(password_hash(password,salt),salt,uid))
        con.execute('DELETE FROM sessions WHERE user_id=?',(uid,))
        return handler.respond({'ok':True},cookie='bird_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
    if data.get('confirm') is not True:
        raise ValueError('请明确确认注销与删除本机记录')
    # Shared itineraries keep other members' independent copies and amounts.
    tables={row[0] for row in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if 'shared_plans' in tables:
        from collaboration_v2 import active, invalidate
        for row in con.execute('SELECT * FROM shared_plans').fetchall():
            room=json.loads(row['body'])
            if not any(m['id']==uid for m in room['members']):
                continue
            for member in room['members']:
                if member['id']==uid:
                    member.update(deleted=True,name='已注销用户',confirmed=None)
                    member.pop('privateBudget',None);member.pop('privateConstraints',None)
            if not active(room):
                con.execute('DELETE FROM shared_plans WHERE id=?',(row['id'],));continue
            for comment in room['comments']:
                if comment.get('name')==user['username']:
                    comment.update(name='已注销用户',text='留言已删除')
            for change in room['changes']:
                if change.get('name')==user['username']:
                    change['name']='已注销用户'
            for item in room['items']:
                item['votes'].pop(uid,None)
            room.get('copies',{}).pop(uid,None)
            room['locks']={k:v for k,v in room['locks'].items() if v['owner']!=uid}
            invalidate(room)
            con.execute('UPDATE shared_plans SET body=?,revision=revision+1 WHERE id=?',(json.dumps(room,ensure_ascii=False),row['id']))
    if 'rooms' in tables:
        con.execute('DELETE FROM rooms WHERE owner_id=?',(uid,))
        for table in ('room_members','room_votes','match_picks','match_ready','room_comments','social_links'):
            con.execute('DELETE FROM '+table+' WHERE user_id=?',(uid,))
        con.execute('UPDATE room_tasks SET claimed_by=NULL WHERE claimed_by=?',(uid,))
    if 'journey_proposals' in tables:
        con.execute('DELETE FROM journey_proposals WHERE owner=?',(uid,))
    for table in ('sessions','messages','reports','records'):
        con.execute('DELETE FROM '+table+' WHERE user_id=?',(uid,))
    con.execute('DELETE FROM blocks WHERE user_id=? OR blocked_id=?',(uid,hashlib.sha256(uid.encode()).hexdigest()[:12]))
    con.execute('DELETE FROM users WHERE id=?',(uid,))
    return handler.respond({'ok':True},cookie='bird_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
