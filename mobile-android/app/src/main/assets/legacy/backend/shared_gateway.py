"""Only explicitly shared itineraries cross the device's service boundary."""
import copy
import json
import math
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from http.cookies import SimpleCookie

NODE_FIELDS=('id','placeId','name','minutes','intro','locked','reserved','travelMinutes','startAt',
             'windowStart','windowEnd','day','longitude','latitude','coordinateSystem','distanceMeters',
             'transport','sources','experience')
ACTIONS={'vote','confirm','delete','lock','unlock','edit','date','budget','comment','cost'}

def initialize(con):
    con.execute('CREATE TABLE IF NOT EXISTS shared_connections(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,base TEXT NOT NULL,session TEXT NOT NULL,remote_user TEXT NOT NULL,username TEXT NOT NULL)')
    con.execute('CREATE TABLE IF NOT EXISTS shared_bindings(owner TEXT REFERENCES users(id) ON DELETE CASCADE,base TEXT NOT NULL,remote_user TEXT NOT NULL,room TEXT NOT NULL,trip TEXT NOT NULL,copy_id TEXT,PRIMARY KEY(owner,base,remote_user,room))')

def address(value):
    value=str(value).strip().rstrip('/')
    parsed=urllib.parse.urlsplit(value)
    if parsed.scheme!='https' or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
        raise ValueError('请填写 HTTPS 同行服务根地址')
    if parsed.port is not None and not 1<=parsed.port<=65535:raise ValueError('服务端口不正确')
    if len(value)>2000:
        raise ValueError('服务地址过长')
    return value

def local_candidate(con,uid,config,room_id,incoming):
    binding=con.execute('SELECT * FROM shared_bindings WHERE owner=? AND base=? AND remote_user=? AND room=?',
                        (uid,config['base'],config['remote_user'],room_id)).fetchone()
    if not binding:raise ValueError('找不到本机原始计划，请重新加入同行')
    original=con.execute('SELECT data FROM records WHERE id=? AND user_id=?',(binding['trip'],uid)).fetchone()
    if not original:raise ValueError('本机原始计划已移除')
    own=json.loads(original['data']);plan=shared_plan(incoming)
    for key in ('budget','endDate','returnDeadline','returnMaximum','allowTimeIncrease','allowBudgetIncrease',
                'budgetMaximum','outbound','returnTrain','lodging','startAt','dayStarts','returnDeparture',
                'returnArrival','returnBufferMinutes','returnTravelMinutes','foodPreferences'):
        if key in own:plan[key]=copy.deepcopy(own[key])
    if incoming.get('budget') is not None:plan['budget']=incoming['budget']
    costs=copy.deepcopy(own.get('costs',{}));shares=incoming.get('costs',{})
    if not isinstance(shares,dict):raise ValueError('同行费用格式不正确')
    from journey_rules import amount,evaluate
    for key,value in shares.items():
        if key not in ('rail','lodging','local','tickets','gifts','food','entertainment'):continue
        share=amount(value);original_cost=costs.get(key)
        if isinstance(original_cost,dict):
            costs[key]={bound:round(amount(original_cost.get(bound))+share,2) if original_cost.get(bound) is not None and share is not None else None for bound in ('min','max')}
        elif original_cost is not None and share is not None:costs[key]=round(amount(original_cost)+share,2)
        else:costs[key]={'min':share,'max':None}
    plan.update(costs=costs,status='ready',notes=[],expenses=[],sharedSource=room_id,version=incoming.get('version',1))
    if not evaluate(plan)['canFinalize']:raise ValueError('共同安排与本人的预算或返程冲突，请先调整本机计划')
    return binding,plan

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def exchange(base,path,method,data=None,session=''):
    """No cookies, personal requests or redirects escape the selected service."""
    headers={'Content-Type':'application/json','User-Agent':'Zhuye-Shared/0.6'}
    if session:headers['Cookie']='bird_session='+session
    payload=json.dumps(data,ensure_ascii=False).encode() if data is not None else None
    request=urllib.request.Request(base+path,data=payload,method=method,headers=headers)
    try:
        response=urllib.request.build_opener(NoRedirect()).open(request,timeout=12)
    except urllib.error.HTTPError as error:
        response=error
    except (urllib.error.URLError,TimeoutError,OSError):
        raise ValueError('同行服务暂时无法连接')
    with response:
        raw=response.read(2_000_001)
        if len(raw)>2_000_000:
            raise ValueError('同行服务响应过大')
        try:body=json.loads(raw)
        except (ValueError,UnicodeError):raise ValueError('同行服务未返回有效资料')
        if not isinstance(body,dict):raise ValueError('同行服务响应格式不正确')
        cookies=SimpleCookie()
        for header in response.headers.get_all('Set-Cookie',[]):cookies.load(header)
        cookie=cookies.get('bird_session')
        return response.status,body,cookie.value if cookie else ''

def shared_plan(plan):
    if not isinstance(plan,dict):raise ValueError('共享计划格式不正确')
    cities=plan.get('cities') or [plan.get('city','')]
    if not isinstance(cities,list) or len(cities)!=1 or not isinstance(cities[0],str) or not cities[0].strip():
        raise ValueError('请先确定同一个目的地')
    if len(cities[0])>100:raise ValueError('城市名称过长')
    nodes=plan.get('stops')
    if not isinstance(nodes,list) or not 1<=len(nodes)<=100 or any(not isinstance(n,dict) for n in nodes):
        raise ValueError('请先添加景点')
    clean=[]
    for node in nodes:
        item={key:copy.deepcopy(node[key]) for key in NODE_FIELDS if key in node}
        if not isinstance(item.get('name'),str) or not item['name'].strip():raise ValueError('地点名称不能为空')
        item.setdefault('id',secrets.token_hex(8));item['state']='pending';clean.append(item)
        if len(item['name'])>150:raise ValueError('地点名称过长')
        for key in ('intro','experience','transport','placeId'):
            if key in item and (not isinstance(item[key],str) or len(item[key])>5000):raise ValueError('地点内容格式不正确')
        for key,bound in (('longitude',180),('latitude',90)):
            if item.get(key) is not None and (isinstance(item[key],bool) or not isinstance(item[key],(int,float)) or not math.isfinite(item[key]) or abs(item[key])>bound):raise ValueError('地点坐标不正确')
        if 'sources' in item:
            if not isinstance(item['sources'],list):raise ValueError('地点来源格式不正确')
            item['sources']=[{'title':str(s.get('title',''))[:200],'url':s['url'][:2000]} for s in item['sources'][:20] if isinstance(s,dict) and isinstance(s.get('url'),str) and urllib.parse.urlsplit(s['url']).scheme in ('https','http')]
    result={'city':cities[0],'cities':cities[:],'title':str(plan.get('title',cities[0]))[:200],
            'date':str(plan.get('date',''))[:10],'stops':clean}
    from journey_rules import evaluate
    evaluate(result)
    return result

def connection(con,uid):
    initialize(con)
    return con.execute('SELECT * FROM shared_connections WHERE owner=?',(uid,)).fetchone()

def configure(handler,con,uid,method,data):
    current=connection(con,uid)
    if method=='GET':
        return handler.respond({'connected':bool(current),'url':current['base'] if current else '',
                                'username':current['username'] if current else ''})
    if method=='DELETE':
        con.execute('DELETE FROM shared_connections WHERE owner=?',(uid,))
        return handler.respond({'connected':False})
    if method!='POST':return handler.respond({'error':'不支持该操作'},405)
    base=address(data.get('url',''));mode=data.get('mode','login')
    if mode not in ('login','register'):raise ValueError('请选择登录或注册')
    username=str(data.get('username','')).strip();password=str(data.get('password',''))
    if not 2<=len(username)<=40 or not 10<=len(password)<=200:raise ValueError('请填写同行账号和密码')
    status,body,cookie=exchange(base,'/api/auth/'+mode,'POST',{'username':username,'password':password})
    if status>=400:return handler.respond({'error':str(body.get('error','同行账号登录失败'))[:300]},status)
    if not re.fullmatch(r'[A-Za-z0-9_-]{20,200}',cookie) or not isinstance(body.get('id'),str):
        raise ValueError('同行服务不兼容')
    con.execute('INSERT INTO shared_connections VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET base=excluded.base,session=excluded.session,remote_user=excluded.remote_user,username=excluded.username',
                (uid,base,cookie,body['id'],username))
    return handler.respond({'connected':True,'url':base,'username':username})

def forward(handler,con,uid,method,path,data):
    config=connection(con,uid)
    if not config:return None
    root=path=='/api/collaboration'
    joining=path=='/api/collaboration/join'
    match=re.fullmatch(r'/api/collaboration/([a-f0-9]{24})(?:/([a-z-]+))?',path)
    if not (root or joining or match):return handler.respond({'error':'同行操作不存在'},404)
    if method=='GET' and not (root or match and not match[2]):return handler.respond({'error':'不支持该操作'},405)
    if method not in ('GET','POST'):return handler.respond({'error':'不支持该操作'},405)
    if match and method=='POST' and match[2] not in ACTIONS|{'copy'}:return handler.respond({'error':'同行操作不存在'},404)
    allowed={'vote':('revision','key','choice'),'confirm':('revision','version'),'delete':('revision',),
             'lock':('revision','key'),'unlock':('revision','key'),'edit':('revision','key','patch'),
             'date':('revision','date'),'budget':('revision','budget'),'comment':('revision','key','text'),
             'cost':('revision','title','total','unit','participants','category'),'copy':('revision',)}
    outgoing={key:copy.deepcopy(data[key]) for key in allowed.get(match[2],()) if key in data} if match and method=='POST' else None
    if match and match[2]=='edit' and isinstance(outgoing.get('patch'),dict):
        outgoing['patch']={key:value for key,value in outgoing['patch'].items() if key in NODE_FIELDS}
    trip_id=None
    if method=='POST' and (root or joining):
        from collaboration_v2 import import_trip
        trip_id=data.get('tripId');_,plan=import_trip(con,uid,trip_id)
        outgoing={'devicePlan':shared_plan(plan)}
        if joining:outgoing['invite']=str(data.get('invite',''))[:100]
    copying=match and match[2]=='copy'
    if match and match[2]=='confirm':
        status,current,_=exchange(config['base'],'/api/collaboration/'+match[1],'GET',None,config['session'])
        if status>=400:return handler.respond({'error':str(current.get('error','读取同行计划失败'))[:300]},status)
        room=current['room']
        if room['revision']!=data.get('revision'):return handler.respond({'error':'同伴已修改计划，请刷新'},409)
        costs={}
        for row in room['costs']:
            category=row.get('category','entertainment');share=row['shares'].get(room['myId'])
            if share is not None:costs[category]=round(costs.get(category,0)+share,2)
        local_candidate(con,uid,config,match[1],{'title':room['title'],'city':room['city'],'cities':[room['city']],
                         'date':room['date'],'stops':[i['node'] for i in room['items'] if i['status']=='approved'],
                         'budget':room.get('myBudget'),'costs':costs,'version':room['version']})
    remote_path=path[:-4]+'device-copy' if copying else path
    status,body,_=exchange(config['base'],remote_path,method,outgoing,config['session'])
    if status>=400:return handler.respond({'error':str(body.get('error','同行操作失败'))[:300]},status)
    if trip_id:
        room=body.get('room',{}).get('id')
        if not isinstance(room,str) or not re.fullmatch(r'[a-f0-9]{24}',room):raise ValueError('同行服务返回的计划编号不正确')
        con.execute('INSERT INTO shared_bindings VALUES(?,?,?,?,?,NULL) ON CONFLICT(owner,base,remote_user,room) DO UPDATE SET trip=excluded.trip',
                    (uid,config['base'],config['remote_user'],room,trip_id))
    if copying:
        binding=con.execute('SELECT * FROM shared_bindings WHERE owner=? AND base=? AND remote_user=? AND room=?',
                            (uid,config['base'],config['remote_user'],match[1])).fetchone()
        existing=binding['copy_id'] if binding else None
        if existing and con.execute('SELECT id FROM records WHERE id=? AND user_id=?',(existing,uid)).fetchone():
            return handler.respond({'id':existing})
        binding,plan=local_candidate(con,uid,config,match[1],body.get('plan',{}))
        rid=secrets.token_hex(16);now=time.time()
        con.execute('INSERT INTO records VALUES(?,?,?,?,?,?,?)',(rid,uid,'trip',json.dumps(plan,ensure_ascii=False),'private',now,now))
        con.execute('UPDATE shared_bindings SET copy_id=? WHERE owner=? AND base=? AND remote_user=? AND room=?',
                    (rid,uid,config['base'],config['remote_user'],match[1]))
        return handler.respond({'id':rid},201)
    if match and match[2]=='delete':
        con.execute('DELETE FROM shared_bindings WHERE owner=? AND base=? AND remote_user=? AND room=?',
                    (uid,config['base'],config['remote_user'],match[1]))
    return handler.respond(body,status)
