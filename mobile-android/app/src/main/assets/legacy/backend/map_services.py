"""Server-side Amap adapter. Credentials never enter the APK or browser bundle."""
import json
import math
import os
import time
import urllib.error
import urllib.parse
import urllib.request

PATHS={'walking':'/v3/direction/walking','driving':'/v3/direction/driving','cycling':'/v4/direction/bicycling','transit':'/v3/direction/transit/integrated'}

def point(value):
    if not isinstance(value,(tuple,list)) or len(value)!=2:
        raise ValueError('请填写经纬度')
    if any(isinstance(v,bool) for v in value):
        raise ValueError('经纬度不正确')
    result=[float(v) for v in value]
    if any(not math.isfinite(v) for v in result) or abs(result[0])>180 or abs(result[1])>90:
        raise ValueError('经纬度不正确')
    return ','.join(f'{v:.6f}' for v in result)

def request(path,params):
    key=os.environ.get('BIRD_AMAP_KEY')
    if not key:
        return None
    query=urllib.parse.urlencode({**params,'key':key,'output':'JSON'})
    try:
        req=urllib.request.Request('https://restapi.amap.com'+path+'?'+query,headers={'User-Agent':'Zhuye/0.4'})
        with urllib.request.urlopen(req,timeout=8) as response:
            raw=response.read(2_000_001)
            if len(raw)>2_000_000:
                return None
            body=json.loads(raw)
            if not isinstance(body,dict):
                return None
            if body.get('status') not in (1,'1') and body.get('errcode')!=0:
                return None
            return body
    except (urllib.error.URLError,TimeoutError,ValueError,OSError):
        return None

def geocode(data):
    address=str(data.get('address','')).strip()
    city=str(data.get('city','')).strip()
    if not address or len(address)>200 or len(city)>100:
        raise ValueError('请填写地点名称和城市')
    result=request('/v3/geocode/geo',{'address':address,'city':city})
    if result is None:
        return {'status':'unavailable','items':[]}
    found=[]
    for item in result.get('geocodes',[])[:20]:
        raw=str(item.get('location','')).split(',')
        if len(raw)!=2:
            continue
        try:
            coordinates=[float(v) for v in raw];point(coordinates)
        except (ValueError,TypeError):
            continue
        found.append({'address':item.get('formatted_address',''),'coordinates':coordinates,'coordinateSystem':'gcj02','adcode':item.get('adcode','')})
    return {'status':'available' if found else 'not_found','items':found,'provider':'amap','retrievedAt':time.time()}

def convert(value,system):
    original=point(value)
    if system=='gcj02':
        return original
    if system!='wgs84':
        raise ValueError('坐标系不正确')
    result=request('/v3/assistant/coordinate/convert',{'locations':original,'coordsys':'gps'})
    if not result or not isinstance(result.get('locations'),str):
        return None
    coordinates=result['locations'].split(';')[0].split(',')
    return point(coordinates)

def route(data):
    mode=data.get('mode','walking')
    if mode not in PATHS:
        raise ValueError('出行方式不正确')
    origin=convert(data.get('origin'),data.get('originSystem','wgs84'))
    destination=convert(data.get('destination'),data.get('destinationSystem','wgs84'))
    if origin is None or destination is None:
        return {'status':'unavailable','distanceMeters':None,'durationSeconds':None}
    params={'origin':origin,'destination':destination}
    if mode=='transit':
        city=str(data.get('city','')).strip()
        if not city or len(city)>100:
            raise ValueError('公交规划需要城市')
        params.update({'city':city,'cityd':city,'extensions':'all'})
    result=request(PATHS[mode],params)
    if result is None:
        return {'status':'unavailable','distanceMeters':None,'durationSeconds':None}
    content=result.get('data',{}) if mode=='cycling' else result.get('route',{})
    if not isinstance(content,dict):
        return {'status':'unavailable','distanceMeters':None,'durationSeconds':None}
    candidates=content.get('transits' if mode=='transit' else 'paths',[])
    if not isinstance(candidates,list) or not candidates or not isinstance(candidates[0],dict):
        return {'status':'not_found','distanceMeters':None,'durationSeconds':None}
    chosen=candidates[0]
    try:
        distance=float(chosen['distance']);duration=float(chosen['duration'])
        if not math.isfinite(distance) or not math.isfinite(duration) or min(distance,duration)<0:
            raise ValueError()
    except (ValueError,TypeError,KeyError):
        return {'status':'unavailable','distanceMeters':None,'durationSeconds':None}
    return {'status':'available','provider':'amap','mode':mode,'distanceMeters':distance,'durationSeconds':duration,
            'coordinateSystem':'gcj02','retrievedAt':time.time(),'steps':chosen.get('steps',[]),'segments':chosen.get('segments',[])}

def weather(data):
    city=str(data.get('city','')).strip()
    if not city or len(city)>100:
        raise ValueError('请填写城市或行政区编码')
    result=request('/v3/weather/weatherInfo',{'city':city,'extensions':'all'})
    if result is None:
        return {'status':'unavailable','forecasts':[]}
    return {'status':'available','provider':'amap','retrievedAt':time.time(),'forecasts':result.get('forecasts',[])}

def handle(handler,con,method,path,data):
    handler.user(con)
    if method!='POST':
        return handler.respond({'error':'不支持该操作'},405)
    action=path.rsplit('/',1)[-1]
    functions={'geocode':geocode,'route':route,'weather':weather}
    if action not in functions:
        return handler.respond({'error':'接口不存在'},404)
    return handler.respond(functions[action](data))
