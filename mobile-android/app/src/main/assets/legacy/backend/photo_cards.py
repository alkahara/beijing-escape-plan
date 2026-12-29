"""Photo cards bind explicit selections to curated places without inference."""
import hashlib
import random
import re
from knowledge import items


def choose(cards, cities=None, rng=None):
    rng=rng or random.SystemRandom()
    if cities is None:
        result=list(cards);rng.shuffle(result);return result
    if not isinstance(cities,list) or len(cities)>102 or any(not isinstance(c,str) or len(c)>100 for c in cities):
        raise ValueError('候选城市格式不正确')
    buckets={city:[] for city in set(cities)}
    for card in cards:
        if card['city'] in buckets:
            buckets[card['city']].append(card)
    eligible=[city for city,bucket in buckets.items() if bucket]
    rng.shuffle(eligible)
    if len(eligible)>=10:
        return [rng.choice(buckets[city]) for city in eligible[:10]]
    for bucket in buckets.values():
        rng.shuffle(bucket)
    result=[]
    while len(result)<10:
        batch=[city for city in eligible if buckets[city]]
        if not batch:
            break
        rng.shuffle(batch)
        for city in batch:
            result.append(buckets[city].pop())
            if len(result)==10:
                break
    return result


def handle(handler,con,method,data):
    if method!='POST':
        return handler.respond({'error':'不支持该操作'},405)
    cards=[]
    for item in items(con):
        for photo in item.get('photos',[]):
            url=str(photo.get('url',''))
            if not photo.get('rights') or not (url.startswith('https://') or re.fullmatch(r'/dev/assets/curated-photos/[a-z0-9-]+\.jpg',url)):
                continue
            identity=hashlib.sha256((item['id']+'|'+photo['url']).encode()).hexdigest()[:24]
            cards.append({'id':identity,'placeId':item['id'],'city':item['city'],'name':item['name'],
                          'description':str(photo.get('description',''))[:80], 'image':photo['url'],'rights':photo['rights'],
                          'author':photo.get('author',''),'licenseUrl':photo.get('licenseUrl',''),'source':photo.get('source','')})
    return handler.respond({'items':choose(cards,data.get('cities')),'mode':'daily' if data.get('cities') is None else 'pretrip'})
