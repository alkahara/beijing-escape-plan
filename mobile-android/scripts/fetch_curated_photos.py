"""Copy seven independently reviewed, openly licensed photographs unchanged."""
import hashlib
import json
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy'
PHOTOS=[
 ('tianjin-avenues','天津市区','五大道','Five Great Avenues 21488-Tianjin (49063744716).jpg','xiquinhosilva','CC BY 2.0','https://creativecommons.org/licenses/by/2.0/'),
 ('datong-yungang','大同','云冈石窟','Yungang1.jpg','Marcin Białek','CC BY-SA 4.0','https://creativecommons.org/licenses/by-sa/4.0/'),
 ('qingdao-pier','青岛','栈桥','Qingdao Zhan Qiao.jpg','M. Weitzel','CC BY-SA 2.5','https://creativecommons.org/licenses/by-sa/2.5/'),
 ('luoyang-longmen','洛阳','龙门石窟','Luoyang longmen grottoes.jpg','Tgasrio','CC0 1.0','https://creativecommons.org/publicdomain/zero/1.0/'),
 ('jinan-baotu','济南','趵突泉景区','Baotu Spring IMG 0476 - panoramio.jpg','George Wenn','CC BY-SA 3.0','https://creativecommons.org/licenses/by-sa/3.0/'),
 ('qinhuangdao-gate','秦皇岛、山海关','天下第一关（含钟鼓楼）','Shanhaiguan.jpg','BenBenW','CC BY 2.0','https://creativecommons.org/licenses/by/2.0/'),
 ('zhengding-temple','石家庄、正定','隆兴寺','Longxing Temple, Zhengding 3.jpg','E2568','CC0 1.0','https://creativecommons.org/publicdomain/zero/1.0/'),
]

def main():
    destination=ROOT/'dev/assets/curated-photos'
    destination.mkdir(parents=True,exist_ok=True)
    rows=[]
    for identity,city,name,filename,author,license_name,license_url in PHOTOS:
        digest=hashlib.md5(filename.replace(' ','_').encode()).hexdigest()
        encoded=urllib.parse.quote(filename.replace(' ','_'),safe='')
        download=f'https://upload.wikimedia.org/wikipedia/commons/{digest[0]}/{digest[:2]}/{encoded}'
        local=destination/(identity+'.jpg')
        if not local.exists():
            request=urllib.request.Request(download,headers={'User-Agent':'ZhuyePrototype/0.5 (https://github.com/alkahara/beijing-escape-plan)'})
            with urllib.request.urlopen(request,timeout=30) as response:
                content=response.read(6_000_001)
                if response.headers.get_content_type()!='image/jpeg' or not content.startswith(b'\xff\xd8\xff') or len(content)>6_000_000:
                    raise ValueError('Unexpected photograph response')
            local.write_bytes(content)
        body=local.read_bytes()
        rows.append({'id':identity,'city':city,'name':name,'url':'/dev/assets/curated-photos/'+local.name,
                     'author':author,'license':license_name,'licenseUrl':license_url,
                     'source':'https://commons.wikimedia.org/wiki/File:'+urllib.parse.quote(filename.replace(' ','_'),safe=''),
                     'download':download,'sha256':hashlib.sha256(body).hexdigest(),'retrievedAt':date.today().isoformat(),
                     'changes':'原文件未修改；界面按容器显示'})
        print(identity,len(body))
    (ROOT/'data/curated-photos.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding='utf-8')

if __name__=='__main__':
    main()
