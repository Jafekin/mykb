"""Integration check using temporary accounts; does not modify source documents."""
import http.cookiejar,json,secrets,urllib.request,urllib.error,os
from pathlib import Path
BASE=os.environ.get('SITE_URL','http://127.0.0.1:4173')
def client():return urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(opener,path,body=None,method=None):
 request=urllib.request.Request(BASE+path,data=None if body is None else json.dumps(body).encode(),headers={} if body is None else {'Content-Type':'application/json'},method=method)
 try:
  with opener.open(request,timeout=20) as response:return response.status,json.loads(response.read()) if method!='HEAD' else None
 except urllib.error.HTTPError as error:return error.code,json.loads(error.read()) if method!='HEAD' else None
def call_raw(opener,path,method=None):
 request=urllib.request.Request(BASE+path,method=method)
 try:
  with opener.open(request,timeout=20) as response:return response.status,response.read() if method!='HEAD' else b''
 except urllib.error.HTTPError as error:return error.code,error.read() if method!='HEAD' else b''
admin=client();guest=client();anon=client()
password=(Path(__file__).resolve().parent.parent/'private/admin-initial-password.txt').read_text().split('初始密码：')[1].splitlines()[0]
assert call(anon,'/data/index.json')[0]==401
assert call(anon,'/api/state')[0]==401
assert call(anon,'/data/index.json',method='HEAD')[0]==401
assert call(admin,'/api/auth/login',{'username':'admin','password':password})[0]==200
index=call(admin,'/data/index.json')[1];allowed=next(item for item in index['items'] if item['section']=='notes');key=allowed['section']+'::'+allowed['category'];hidden=next(item for item in index['items'] if item['section']+'::'+item['category']!=key)
username='check_'+secrets.token_hex(4);pw=secrets.token_urlsafe(16)
assert call(admin,'/api/admin/users',{'action':'create','username':username,'password':pw,'permissions':{'visible':[key]}})[0]==200
user=next(user for user in call(admin,'/api/admin/users')[1]['users'] if user['username']==username)
try:
 assert call(guest,'/api/auth/login',{'username':username,'password':pw})[0]==200
 filtered=call(guest,'/data/index.json')[1]
 assert filtered['items'] and all(item['section']+'::'+item['category']==key for item in filtered['items'])
 for path in ['/data/articles/'+hidden['id']+'.json','/api/articles/'+hidden['id'],'/data/%61rticles/'+hidden['id']+'.json']:
  assert call(guest,path)[0]==403,path
 assert call(guest,'/api/admin/users')[0]==403
 assert call(guest,'/api/index/rebuild',{})[0]==403
 assert call(guest,'/api/articles/'+allowed['id'],{'body':'must not write'})[0]==403
 assert call(guest,'/api/articles/'+allowed['id']+'/delete',{})[0]==403
 assert call(guest,'/api/articles',{'section':'notes','category':allowed['category'],'title':'must not create','body':'x'})[0]==403
 agent_img='/content-files/04-%E8%AE%BA%E6%96%87/%E6%99%BA%E8%83%BD%E4%BD%93%20Agent/assets/test-fig1.png'
 cv_img='/content-files/04-%E8%AE%BA%E6%96%87/%E8%AE%A1%E7%AE%97%E6%9C%BA%E8%A7%86%E8%A7%89/assets/cv-fig1.png'
 assert call_raw(anon,agent_img)[0]==401
 assert call_raw(anon,agent_img,method='HEAD')[0]==401
 assert call_raw(anon,cv_img)[0]==401
 assert call_raw(anon,cv_img,method='HEAD')[0]==401
 status,raw=call_raw(admin,agent_img);assert status==200 and raw.startswith(b'\x89PNG')
 status,raw=call_raw(admin,cv_img);assert status==200 and raw.startswith(b'\x89PNG')
 assert call_raw(admin,'/content-files/../private/accounts.sqlite3')[0] in (403,404)
 assert call_raw(admin,'/content-files/%2e%2e/private/accounts.sqlite3')[0] in (403,404)
 assert call_raw(guest,'/content-files/%2e%2e/data/articles/'+hidden['id']+'.json')[0]==403
 assert call_raw(guest,agent_img)[0]==403
 assert call_raw(guest,cv_img)[0]==403
 paper_username='paper_'+secrets.token_hex(4);paper_pw=secrets.token_urlsafe(16);paper_user=None
 assert call(admin,'/api/admin/users',{'action':'create','username':paper_username,'password':paper_pw,'permissions':{'visible':['papers::智能体 Agent']}})[0]==200
 paper_user=next(u for u in call(admin,'/api/admin/users')[1]['users'] if u['username']==paper_username)
 try:
  paper_client=client()
  assert call(paper_client,'/api/auth/login',{'username':paper_username,'password':paper_pw})[0]==200
  status,raw=call_raw(paper_client,agent_img);assert status==200 and raw.startswith(b'\x89PNG')
  assert call_raw(paper_client,cv_img)[0]==403
 finally:
  if paper_user:
   call(admin,'/api/admin/users',{'action':'delete','id':paper_user['id']})
 assert call(guest,'/api/state',{'key':'saved','value':{allowed['id']:True}})[0]==200
 tags={'local:'+allowed['id']:['待读','技术']}
 assert call(guest,'/api/state',{'key':'savedTags','value':tags})[0]==200
 assert call(guest,'/api/state',{'key':'savedTags','value':{'local:x':['x'*31]}})[0]==400
 assert call(guest,'/api/state',{'key':'accentTheme','value':'yellow'})[0]==200
 assert call(guest,'/api/state',{'key':'accentTheme','value':'invalid'})[0]==400
 other=client();assert call(other,'/api/auth/login',{'username':username,'password':pw})[0]==200
 assert call(other,'/api/state')[1]['saved'][allowed['id']] is True
 assert call(other,'/api/state')[1]['savedTags']==tags
 assert call(other,'/api/state')[1]['accentTheme']=='yellow'
 assert not call(admin,'/api/state')[1].get('accentTheme')
 assert not call(admin,'/api/state')[1].get('savedTags')
 assert call(admin,'/api/state')[1].get('saved',{}).get(allowed['id']) is not True
 # Personal documents remain private even from other administrators and bypass shared create permissions.
 status, created = call(guest,'/api/articles',{'section':'saved','title':'我的私有笔记','category':'私有分类','body':'仅本账号可见的正文','user_id':1})
 assert status == 201, created
 identity=created['id']; document_path='/api/articles/'+identity
 assert any(item['id']==identity and item['personal'] for item in call(other,'/data/index.json')[1]['items'])
 assert all(item['id']!=identity for item in call(admin,'/data/index.json')[1]['items'])
 for path in [document_path, '/data/articles/'+identity+'.json']:
  assert call(admin,path)[0]==404
  assert call(admin,path,method='HEAD')[0]==404
  assert call(anon,path)[0]==401
 status, source=call(other,document_path);assert status==200 and '仅本账号可见' in source['body']
 assert call(admin,document_path,{'body':'不能改','revision':source['revision']})[0]==404
 assert call(admin,document_path+'/delete',{'revision':source['revision']})[0]==404
 assert call(guest,document_path,{'body':'更新后的私有正文','revision':'stale'})[0]==409
 assert call(guest,document_path,{'body':'更新后的私有正文','revision':source['revision']})[0]==200
 updated=call(other,document_path)[1];assert updated['body']=='更新后的私有正文'
 assert call(guest,document_path+'/delete',{'revision':source['revision']})[0]==409
 assert call(guest,document_path+'/delete',{'revision':updated['revision']})[0]==200
 assert call(other,document_path)[0]==404
 assert call(guest,'/api/admin/users',{'action':'delete','id':1})[0]==403
 assert call(guest,'/api/state',{'key':'saved','value':{},'user_id':1})[0]==200
 assert call(admin,'/api/admin/users',{'action':'delete','id':user['id']})[0]==200
 assert call(other,'/data/index.json')[0]==401
 print('PASS: login required, category filtering, direct file and HEAD protection, edit/create/delete/admin denial, private persistent favorites, session revocation')
finally:
 call(admin,'/api/admin/users',{'action':'delete','id':user['id']})
