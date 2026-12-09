"""Verify that the live domain serves the member release in this commit."""
import hashlib,json,os,time,urllib.request,urllib.error
from pathlib import Path
from datetime import datetime,timezone
ROOT=Path(__file__).resolve().parents[1]
BASE='https://fanmap.com'
COMMIT=os.environ.get('GITHUB_SHA','manual')
FILES=['index.html','assets/nearby.js','assets/gatherings.js','assets/local-network.js','assets/member-app.js','assets/access.js','assets/access-config.js','assets/access.css','assets/web-app.css','assets/vendor/supabase-2.115.0.js','reset/index.html','privacy/index.html','terms/index.html','sitemap.xml','robots.txt']
EXCLUDED=['mobile/App.js','assets/data/team-base.js','research/venue-research.json','supabase/migrations/20260909030000_member_access.sql']
EXPECTED={p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in FILES}
def get(path,suffix):
    target=BASE+('/' if path=='index.html' else '/'+path)+suffix
    request=urllib.request.Request(target,headers={'User-Agent':'FanMap-release-check/1.0','Cache-Control':'no-cache'})
    try:
        with urllib.request.urlopen(request,timeout=20) as response:return response.status,response.read()
    except urllib.error.HTTPError as error:return error.code,b''
for attempt in range(1,25):
    try:
        suffix='?release='+COMMIT+'&check='+str(attempt)
        for path in FILES:
            status,body=get(path,suffix)
            if status!=200 or hashlib.sha256(body).hexdigest()!=EXPECTED[path]:raise RuntimeError(path+': public content has not reached the member release')
        status,body=get('index.html','')
        if status!=200 or b'id="authDialog"' not in body:raise RuntimeError('Member homepage has not reached the live domain')
        for path in EXCLUDED:
            status,_=get(path,suffix)
            if status not in (403,404):raise RuntimeError(path+': unused private/backend source should remain excluded')
        report={'status':'verified-live-member-site','domain':BASE,'commit':COMMIT,'checkedAt':datetime.now(timezone.utc).isoformat(),'accountRequired':True,'publicFilesVerified':FILES,'savedData':'member account'}
        (ROOT/'test-results').mkdir(exist_ok=True)
        (ROOT/'test-results/public-release.json').write_text(json.dumps(report,indent=2)+'\n')
        print(json.dumps(report,indent=2));break
    except Exception as error:
        print('Attempt',attempt,str(error),flush=True)
        if attempt==24:raise
        time.sleep(10)
