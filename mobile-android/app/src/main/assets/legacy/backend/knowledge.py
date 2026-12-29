"""Editable local knowledge layered over the existing source archive."""
import hashlib
import hmac
import json
import os
import re
import secrets
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
KINDS = {'sight', 'food', 'shop', 'culture', 'transport', 'lodging', 'route', 'experience', 'ticket'}

@lru_cache(maxsize=1)
def seeds():
    source = json.loads((ROOT / 'data/research/城市实用资料-样板3城.json').read_text(encoding='utf-8-sig'))
    result = []
    for city in source['cities']:
        for ticket in city.get('tickets', []):
            name = ticket.get('spot', '').strip()
            if not name:
                continue
            identity = hashlib.sha256((city['name'] + '|' + name).encode()).hexdigest()[:24]
            kind = 'ticket' if any(t in name for t in ('联票','通票','套票')) else 'sight'
            result.append({'id': identity, 'city': city['name'], 'name': name, 'kind': kind,
                'summary': ticket.get('note', ''), 'tags': [], 'photos': [], 'longitude': None, 'latitude': None,
                'price': ticket.get('peak'), 'priceOff': ticket.get('off'), 'booking': city.get('booking', ''),
                'hours': city.get('hours', {}), 'sources': city.get('sources', []), 'checkedAt': '',
                'verification': 'historical', 'revision': 0})
    text=(ROOT/'dev/assets/travel-data.js').read_text(encoding='utf-8-sig')
    catalog=json.loads(text.split('=',1)[1].strip().rstrip(';'))
    labels={'geo':'地理','history':'历史','culture':'文化','custom':'风俗'}
    for city in catalog['entries']:
        references=[{'title':r[0],'url':r[1]} for r in city.get('refs',[]) if len(r)>=2]
        fields=city.get('fields',{})
        additions=[]
        for food in re.split('[、，；。]',fields.get('food','')):
            if food.strip() and len(food.strip())<=25:
                additions.append(('food',food.strip(),fields['food']))
        for key,label in labels.items():
            if fields.get(key):
                additions.append(('culture',city['name']+' · '+label,fields[key]))
        for kind,name,summary in additions:
            identity=hashlib.sha256((city['name']+'|'+kind+'|'+name).encode()).hexdigest()[:24]
            result.append({'id':identity,'city':city['name'],'name':name,'kind':kind,'summary':summary,
                          'tags':city.get('tags',[]),'photos':[],'longitude':None,'latitude':None,'price':None,'priceOff':None,
                          'booking':'','hours':{},'sources':references,'checkedAt':'','verification':'historical','revision':0})
    photographs=json.loads((ROOT/'data/curated-photos.json').read_text(encoding='utf-8'))
    for item in result:
        item['photos']=[{'url':p['url'],'rights':p['license'],'author':p['author'],
                         'licenseUrl':p['licenseUrl'],'source':p['source'],'description':''}
                        for p in photographs if p['city']==item['city'] and p['name']==item['name']]
    return result

def initialize(con):
    con.execute('CREATE TABLE IF NOT EXISTS knowledge_items(id TEXT PRIMARY KEY,city TEXT NOT NULL,body TEXT NOT NULL,revision INTEGER NOT NULL,deleted INTEGER NOT NULL DEFAULT 0)')

def items(con, city=None):
    initialize(con)
    found = {i['id']: dict(i) for i in seeds() if not city or i['city'] == city}
    for row in con.execute('SELECT * FROM knowledge_items' + (' WHERE city=?' if city else ''), (city,) if city else ()):
        if row['deleted']:
            found.pop(row['id'], None)
        else:
            found[row['id']] = {**json.loads(row['body']), 'id': row['id'], 'revision': row['revision']}
    return list(found.values())

def validate(body):
    if not isinstance(body, dict):
        raise ValueError('资料格式不正确')
    result = {}
    for field, maximum in [('city',100),('name',150),('summary',5000),('booking',2000),('checkedAt',10)]:
        value = body.get(field, '')
        if not isinstance(value, str) or len(value) > maximum:
            raise ValueError('资料字段超出长度')
        result[field] = value.strip()
    if not result['city'] or not result['name'] or body.get('kind') not in KINDS:
        raise ValueError('请填写城市、名称和类型')
    if result['checkedAt']:
        from datetime import date
        date.fromisoformat(result['checkedAt'])
    result['kind'] = body['kind']
    tags = body.get('tags', [])
    if not isinstance(tags,list) or len(tags)>30 or any(not isinstance(t,str) or len(t)>30 for t in tags):
        raise ValueError('标签格式不正确')
    result['tags'] = list(dict.fromkeys(tags))
    sources = body.get('sources', [])
    if not isinstance(sources,list) or len(sources)>20:
        raise ValueError('来源格式不正确')
    result['sources'] = []
    for source in sources:
        if not isinstance(source,dict) or not str(source.get('title','')).strip() or (source.get('url') and urlparse(str(source['url'])).scheme not in ('https','http')):
            raise ValueError('请填写有效来源链接')
        result['sources'].append({'title':str(source.get('title',''))[:200],'url':str(source.get('url',''))[:2000]})
    photos = body.get('photos', [])
    if not isinstance(photos,list) or len(photos)>10:
        raise ValueError('图片格式不正确')
    result['photos'] = []
    for photo in photos:
        local=isinstance(photo,dict) and re.fullmatch(r'/dev/assets/curated-photos/[a-z0-9-]+\.jpg',str(photo.get('url','')))
        if not isinstance(photo,dict) or (not local and urlparse(str(photo.get('url',''))).scheme!='https') or not str(photo.get('rights','')).strip():
            raise ValueError('图片须填写 HTTPS 地址及使用授权')
        result['photos'].append({'url':photo['url'][:2000],'rights':str(photo['rights'])[:300],'description':str(photo.get('description',''))[:80]})
        for key in ('author','licenseUrl','source'):
            value=str(photo.get(key,''))[:2000]
            if key!='author' and value and urlparse(value).scheme!='https':
                raise ValueError('图片来源和许可须使用 HTTPS 链接')
            result['photos'][-1][key]=value
    from journey_rules import amount
    result['price'] = amount(body.get('price'))
    result['priceOff'] = amount(body.get('priceOff'))
    for field, bound in [('longitude',180),('latitude',90)]:
        value = body.get(field)
        if value not in (None,''):
            from math import isfinite
            value=float(value)
            if not isfinite(value) or abs(value)>bound:
                raise ValueError('经纬度不正确')
        else:
            value=None
        result[field] = value
    if (result['longitude'] is None) != (result['latitude'] is None):
        raise ValueError('请同时填写经纬度')
    result['hours'] = body.get('hours', {})
    if not isinstance(result['hours'],(dict,str)) or len(json.dumps(result['hours']))>5000:
        raise ValueError('开放时间格式不正确')
    result['verification'] = 'reviewed' if result['checkedAt'] and result['sources'] else 'unverified'
    return result

def handle(handler, con, method, path, data, query):
    initialize(con)
    city=query.get('city',[''])[0]
    if path=='/api/knowledge' and method=='GET':
        return handler.respond({'items':items(con,city or None)})
    handler.user(con)
    admin=os.environ.get('BIRD_ADMIN_KEY')
    if not admin or not hmac.compare_digest(handler.headers.get('X-Admin-Key',''),admin):
        return handler.respond({'error':'管理员密钥不正确'},403)
    if path=='/api/admin/knowledge':
        if method=='GET':
            return handler.respond({'items':items(con,city or None)})
        if method=='POST':
            body=validate(data.get('item'))
            identity=secrets.token_hex(12)
            con.execute('INSERT INTO knowledge_items VALUES(?,?,?,?,0)',(identity,body['city'],json.dumps(body,ensure_ascii=False),1))
            return handler.respond({'item':{**body,'id':identity,'revision':1}},201)
    match=re.fullmatch(r'/api/admin/knowledge/([a-f0-9]{24})',path)
    if match:
        previous=next((i for i in items(con) if i['id']==match[1]),None)
        if not previous:
            return handler.respond({'error':'资料不存在'},404)
        if data.get('revision')!=previous['revision']:
            return handler.respond({'error':'资料已更新，请重新打开'},409)
        if method=='DELETE':
            changed=con.execute('INSERT INTO knowledge_items VALUES(?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,deleted=1 WHERE knowledge_items.revision=?',(match[1],previous['city'],'{}',previous['revision']+1,previous['revision'])).rowcount
            if not changed:
                return handler.respond({'error':'资料已更新，请重新打开'},409)
            return handler.respond({'ok':True})
        if method=='PATCH':
            body=validate(data.get('item'))
            if body['city']!=previous['city']:
                raise ValueError('请在同一城市下编辑资料')
            revision=previous['revision']+1
            changed=con.execute('INSERT INTO knowledge_items VALUES(?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET body=excluded.body,revision=excluded.revision,deleted=0 WHERE knowledge_items.revision=?',(match[1],body['city'],json.dumps(body,ensure_ascii=False),revision,previous['revision'])).rowcount
            if not changed:
                return handler.respond({'error':'资料已更新，请重新打开'},409)
            return handler.respond({'item':{**body,'id':match[1],'revision':revision}})
    return handler.respond({'error':'接口不存在'},404)
