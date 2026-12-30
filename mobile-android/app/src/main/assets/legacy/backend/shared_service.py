"""Dedicated companion service: no personal library or full web application."""
import re
from urllib.parse import urlsplit
from server import Handler

class SharedHandler(Handler):
    def dispatch(self,method):
        path=urlsplit(self.path).path
        if path=='/health' and method=='GET':
            return self.respond({'status':'ok','service':'zhuye-companion','protocol':1})
        auth=path in ('/api/auth/register','/api/auth/login','/api/auth/logout','/api/account/password','/api/account/delete') and method=='POST'
        identity=path=='/api/me' and method=='GET'
        collection=path=='/api/collaboration' and method in ('GET','POST')
        joining=path=='/api/collaboration/join' and method=='POST'
        room=bool(re.fullmatch(r'/api/collaboration/[a-f0-9]{24}',path)) and method=='GET'
        action=bool(re.fullmatch(r'/api/collaboration/[a-f0-9]{24}/(?:vote|confirm|delete|lock|unlock|edit|date|budget|comment|cost|device-copy)',path)) and method=='POST'
        if not (auth or identity or collection or joining or room or action):
            return self.respond({'error':'该服务只提供同行协作'},404)
        return super().dispatch(method)

    def api(self,con,method,path,data,query):
        if method=='POST' and path in ('/api/collaboration','/api/collaboration/join') and not isinstance(data.get('devicePlan'),dict):
            return self.respond({'error':'请从本机选择并共享旅行计划'},400)
        return super().api(con,method,path,data,query)
