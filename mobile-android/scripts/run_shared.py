"""Run only shared collaboration, with an independent database."""
import argparse
import os
from pathlib import Path
import sqlite3
import ssl
import sys

def main():
    project=Path(__file__).resolve().parents[1]
    parser=argparse.ArgumentParser(description='逐野同行服务')
    parser.add_argument('--host',default='127.0.0.1')
    parser.add_argument('--port',type=int,default=8899)
    parser.add_argument('--database',type=Path,default=project/'runtime/shared-service.sqlite3')
    parser.add_argument('--cert',type=Path)
    parser.add_argument('--key',type=Path)
    args=parser.parse_args()
    if bool(args.cert)!=bool(args.key):parser.error('--cert 和 --key 需一起提供')
    if not 0<=args.port<=65535:parser.error('端口范围不正确')
    database=args.database.resolve()
    if database.exists():
        connection=sqlite3.connect(database)
        try:
            table=connection.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='records'").fetchone()
            if table and connection.execute('SELECT 1 FROM records LIMIT 1').fetchone():
                parser.error('所选数据库含个人记录，请使用独立的同行数据库')
        finally:connection.close()
    os.environ['BIRD_DB']=str(database)
    sys.path.insert(0,str(project/'app/src/main/assets/legacy/backend'))
    import server
    from shared_service import SharedHandler
    server.initialize()
    http=server.ThreadingHTTPServer((args.host,args.port),SharedHandler)
    try:
        if args.cert:
            context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(str(args.cert),str(args.key))
            http.socket=context.wrap_socket(http.socket,server_side=True)
        print('逐野同行服务 '+('https' if args.cert else 'http')+'://'+args.host+':'+str(http.server_port),flush=True)
        http.serve_forever()
    except KeyboardInterrupt:pass
    finally:http.server_close()

if __name__=='__main__':main()
