"""Account-scoped local images, separate from itinerary JSON and shared plans."""
import base64
import re
import secrets
import time

def handle(handler, con, uid, method, path, data):
    con.execute("CREATE TABLE IF NOT EXISTS private_media(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,mime TEXT NOT NULL,body BLOB NOT NULL,created REAL NOT NULL)")
    if path == '/api/media' and method == 'POST':
        image = data.get('image')
        if not isinstance(image, str) or len(image) > 1800000:
            raise ValueError('图片过大，请压缩后重试')
        match = re.fullmatch(r'data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)', image)
        if not match:
            raise ValueError('图片格式不正确')
        try:
            content = base64.b64decode(match[2], validate=True)
        except ValueError:
            raise ValueError('图片数据不正确')
        kind = match[1]
        valid = ((kind == 'jpeg' and content.startswith(b'\xff\xd8\xff')) or
                 (kind == 'png' and content.startswith(b'\x89PNG\r\n\x1a\n')) or
                 (kind == 'webp' and content.startswith(b'RIFF') and content[8:12] == b'WEBP'))
        if not valid:
            raise ValueError('图片内容与格式不符')
        identity = secrets.token_hex(16)
        con.execute('INSERT INTO private_media VALUES(?,?,?,?,?)', (identity, uid, 'image/' + kind, content, time.time()))
        return handler.respond({'id': identity, 'url': '/api/media/' + identity}, 201)
    match = re.fullmatch(r'/api/media/([a-f0-9]{32})', path)
    if not match:
        return handler.respond({'error': '图片不存在'}, 404)
    image = con.execute('SELECT * FROM private_media WHERE id=? AND owner=?', (match[1], uid)).fetchone()
    if not image:
        return handler.respond({'error': '图片不存在'}, 404)
    if method == 'DELETE':
        con.execute('DELETE FROM private_media WHERE id=? AND owner=?', (match[1], uid))
        return handler.respond({'ok': True})
    if method != 'GET':
        return handler.respond({'error': '不支持该操作'}, 405)
    handler.send_response(200)
    handler.send_header('Content-Type', image['mime'])
    handler.send_header('Content-Length', str(len(image['body'])))
    handler.send_header('Cache-Control', 'private, no-store')
    handler.send_header('X-Content-Type-Options', 'nosniff')
    handler.end_headers()
    handler.wfile.write(image['body'])
