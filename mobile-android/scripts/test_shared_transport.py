"""Three isolated processes; actual HTTPS, sessions and SQLite, no mocked API."""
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

def serve(database,cert,key,ca,pipe):
    os.environ['BIRD_DB']=database
    os.environ['SSL_CERT_FILE']=ca
    sys.path.insert(0,str(PROJECT/'app/src/main/assets/legacy/backend'))
    import server
    from shared_service import SharedHandler
    server.initialize()
    class Quiet(SharedHandler if cert else server.Handler):
        def log_message(self,*args):pass
    http=server.ThreadingHTTPServer(('127.0.0.1',0),Quiet)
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
    ctx=multiprocessing.get_context('spawn');processes=[]
    with tempfile.TemporaryDirectory(prefix='zhuye-shared-') as temp:
        folder=Path(temp);cert,key=certificate(folder)
        def start(name,tls=False):
            receiver,sender=ctx.Pipe(duplex=False)
            process=ctx.Process(target=serve,args=(str(folder/(name+'.sqlite3')),cert if tls else '',key if tls else '',cert,sender))
            process.start();processes.append(process);sender.close()
            if not receiver.poll(20):raise RuntimeError('Test service did not start: '+name)
            port=receiver.recv();receiver.close()
            return ('https://localhost:' if tls else 'http://127.0.0.1:')+str(port)
        try:
            remote=start('shared',True);clients=[Client(start('device-a')),Client(start('device-b'))]
            public=Client(remote,cert)
            for path in ('records','media','shared-service','knowledge'):
                try:public.call(path)
                except urllib.error.HTTPError as error:assert error.code==404
                else:raise AssertionError('Personal endpoint exposed: '+path)
            trips=[]
            for i,client in enumerate(clients):
                client.call('auth/register',{'username':'device-'+str(i),'password':'local-password-2026'})
                trip=client.call('records',{'kind':'trip','data':{'title':'天津同行','city':'天津','cities':['天津'],'date':'2027-01-02','budget':600,'stops':[{'id':'river','name':'海河','minutes':60}], 'notes':[{'text':'private-note-'+str(i)}]}})
                trips.append(trip['id'])
                client.call('shared-service',{'url':remote,'mode':'register','username':'companion-'+str(i),'password':'remote-password-2026'})
            created=clients[0].call('collaboration',{'tripId':trips[0]});rid=created['room']['id']
            clients[1].call('collaboration/join',{'tripId':trips[1],'invite':created['invite']})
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
                copy['data']['notes']=[{'text':'independent-local-note'}]
                client.call('records/'+saved['id'],{'data':copy['data']},'PATCH')
                if index==0:
                    client.call('collaboration/'+rid+'/delete',{'revision':room['revision']})
                    remaining=clients[1].call('collaboration/'+rid)['room']
                    assert remaining['finalized']
            assert ids[0]!=ids[1]
            clients[0].call('shared-service',method='DELETE')
            assert len(clients[0].call('records')['items'])==2
            with closing(sqlite3.connect(folder/'shared.sqlite3')) as db:
                assert db.execute('SELECT COUNT(*) FROM records').fetchone()[0]==0
                body=db.execute('SELECT body FROM shared_plans').fetchone()[0]
                assert 'private-note' not in body and 'independent-local-note' not in body
            print('PASS: three isolated services, verified HTTPS, separate accounts, shared consensus, local independent copies, no remote private library, disconnect preservation')
        finally:
            for process in processes:
                process.terminate();process.join(5)

if __name__=='__main__':main()
