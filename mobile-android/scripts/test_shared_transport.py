"""Isolated devices and companion service; real HTTPS and SQLite, no mocked API."""
import argparse
import datetime
from contextlib import closing
import http.cookiejar
import json
import multiprocessing
import os
from pathlib import Path
import sqlite3
import ssl
import sys
import tempfile
import urllib.request

PROJECT=Path(__file__).resolve().parents[1]

def serve(database,cert,key,ca,pipe,port=0):
    os.environ['BIRD_DB']=database
    os.environ['SSL_CERT_FILE']=ca
    sys.path.insert(0,str(PROJECT/'app/src/main/assets/legacy/backend'))
    import server
    from shared_service import SharedHandler
    server.initialize()
    class Quiet(SharedHandler if cert else server.Handler):
        def log_message(self,*args):pass
    http=server.ThreadingHTTPServer(('127.0.0.1',port),Quiet)
    if cert:
        context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);context.load_cert_chain(cert,key)
        http.socket=context.wrap_socket(http.socket,server_side=True)
    pipe.send(http.server_port);pipe.close()
    http.serve_forever()

def certificate(folder):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes,serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID
    key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'localhost')]);now=datetime.datetime.utcnow()
    cert=(x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
          .serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(minutes=5))
          .not_valid_after(now+datetime.timedelta(days=1))
          .add_extension(x509.BasicConstraints(ca=True,path_length=0),critical=True)
          .add_extension(x509.SubjectAlternativeName([x509.DNSName('localhost')]),critical=False)
          .sign(key,hashes.SHA256()))
    certificate=folder/'test-ca.pem';private=folder/'test-key.pem'
    certificate.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    private.write_bytes(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
    return str(certificate),str(private)

class Client:
    def __init__(self,base,ca=None):
        self.base=base;self.opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()),urllib.request.HTTPSHandler(context=ssl.create_default_context(cafile=ca)))
    def call(self,path,data=None,method=None):
        payload=json.dumps(data).encode() if data is not None else None
        request=urllib.request.Request(self.base+'/api/'+path,data=payload,method=method or ('POST' if data is not None else 'GET'),headers={'Content-Type':'application/json'})
        with self.opener.open(request,timeout=15) as response:return json.load(response)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--members',type=int,choices=(2,3,4),default=2)
    parser.add_argument('--restart',action='store_true')
    args=parser.parse_args()
    ctx=multiprocessing.get_context('spawn');processes=[]
    with tempfile.TemporaryDirectory(prefix='zhuye-shared-') as temp:
        folder=Path(temp);cert,key=certificate(folder)
        def start(name,tls=False,port=0):
            receiver,sender=ctx.Pipe(duplex=False)
            process=ctx.Process(target=serve,args=(str(folder/(name+'.sqlite3')),cert if tls else '',key if tls else '',cert,sender,port))
            process.start();processes.append(process);sender.close()
            if not receiver.poll(20):raise RuntimeError('Test service did not start: '+name)
            port=receiver.recv();receiver.close()
            return ('https://localhost:' if tls else 'http://127.0.0.1:')+str(port)
        try:
            remote=start('shared',True);clients=[Client(start('device-'+str(i))) for i in range(args.members)]
            public=Client(remote,cert)
            for path in ('records','media','shared-service','knowledge'):
                try:public.call(path)
                except urllib.error.HTTPError as error:
                    assert error.code==404;error.close()
                else:raise AssertionError('Personal endpoint exposed: '+path)
            trips=[]
            for i,client in enumerate(clients):
                client.call('auth/register',{'username':'device-'+str(i),'password':'local-password-2026'})
                trip=client.call('records',{'kind':'trip','data':{'title':'天津同行','city':'天津','cities':['天津'],'date':'2027-01-02','budget':600,'stops':[{'id':'river','name':'海河','minutes':60},{'id':'choice-'+str(i),'name':'选择-'+str(i),'minutes':30}], 'notes':[{'text':'private-note-'+str(i)}]}})
                trips.append(trip['id'])
                client.call('shared-service',{'url':remote,'mode':'register','username':'companion-'+str(i),'password':'remote-password-2026'})
            created=clients[0].call('collaboration',{'tripId':trips[0]});rid=created['room']['id']
            for index,client in enumerate(clients[1:],1):
                client.call('collaboration/join',{'tripId':trips[index],'invite':created['invite']})
            identities=[client.call('me')['user']['id'] for client in clients]
            if args.restart:
                service=processes[0];service.terminate();service.join(5)
                assert not service.is_alive()
                restored=start('shared',True,int(remote.rsplit(':',1)[1]))
                assert restored==remote
                for client in clients:
                    assert len(client.call('collaboration')['items'])==1
                assert identities==[client.call('me')['user']['id'] for client in clients]
            for index,client in enumerate(clients):
                room=client.call('collaboration/'+rid)['room']
                assert len(room['members'])==args.members
                for item in room['items']:
                    if room['myId'] in item['votes']:continue
                    latest=client.call('collaboration/'+rid)['room']
                    client.call('collaboration/'+rid+'/vote',{'revision':latest['revision'],'key':item['key'],
                                'choice':'no' if index==0 and item['node']['name']=='选择-1' else 'yes'})
            for client in clients:
                room=client.call('collaboration/'+rid)['room']
                client.call('collaboration/'+rid+'/confirm',{'revision':room['revision'],'version':room['version']})
            ids=[]
            for index,client in enumerate(clients):
                room=client.call('collaboration/'+rid)['room']
                saved=client.call('collaboration/'+rid+'/copy',{'revision':room['revision']});ids.append(saved['id'])
                assert saved==client.call('collaboration/'+rid+'/copy',{'revision':room['revision']})
                records=client.call('records')['items'];assert len(records)==2
                copy=next(r for r in records if r['id']==saved['id']);assert copy['data']['notes']==[]
                assert {n['name'] for n in copy['data']['stops']}=={'海河'}|{'选择-'+str(i) for i in range(args.members) if i!=1}
                copy['data']['notes']=[{'text':'independent-local-note'}]
                client.call('records/'+saved['id'],{'data':copy['data']},'PATCH')
                if index==0:
                    client.call('collaboration/'+rid+'/delete',{'revision':room['revision']})
                    remaining=clients[1].call('collaboration/'+rid)['room']
                    assert remaining['finalized']
            assert len(set(ids))==args.members
            clients[0].call('shared-service',method='DELETE')
            assert len(clients[0].call('records')['items'])==2
            with closing(sqlite3.connect(folder/'shared.sqlite3')) as db:
                assert db.execute('SELECT COUNT(*) FROM records').fetchone()[0]==0
                body=db.execute('SELECT body FROM shared_plans').fetchone()[0]
                assert 'private-note' not in body and 'independent-local-note' not in body
            print('PASS:',args.members,'isolated devices, verified HTTPS, restart='+str(args.restart),', mixed votes, frozen agreed places, independent local copies, no remote private library')
        finally:
            for process in processes:
                if process.is_alive():process.terminate()
                process.join(5)

if __name__=='__main__':main()
