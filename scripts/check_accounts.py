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
assert call(anon,'/data/articles-bundle?section=learning')[0]==401
assert call(anon,'/api/state')[0]==401
assert call(anon,'/api/profile')[0]==401
assert call(anon,'/data/index.json',method='HEAD')[0]==401
assert call(admin,'/api/auth/login',{'username':'admin','password':password})[0]==200
assert call(admin,'/api/profile')[0]==200
assert call(admin,'/api/profile',{'name':'Jafekin','tagline':'测试标语','aboutMe':'测试自我介绍','aboutSite':'测试站点介绍','focusAreas':['大模型'],'links':[{'label':'Bad','url':'javascript:alert(1)'}]})[0]==400
assert call(admin,'/api/profile',{'name':'Jafekin','projects':[{'name':'BadProj','desc':'x','tags':'PY','url':'javascript:alert(1)'}]})[0]==400
assert call(admin,'/api/profile',{'name':'Jafekin','tagline':'测试标语','motto':'Keep shipping.','aboutMe':'测试自我介绍','aboutSite':'测试站点介绍','focusAreas':['PYTHON','ROS'],'projects':[{'name':'colab-mcp','desc':'Colab 终端','tags':'PY · MCP','url':'https://github.com/Jafekin/colab-mcp'}],'links':[{'label':'GitHub','url':'https://github.com/Jafekin'}]})[0]==200
saved_profile=call(admin,'/api/profile')[1]['profile']
assert saved_profile['tagline']=='测试标语' and saved_profile['motto']=='Keep shipping.' and len(saved_profile['projects'])==1
summary_req=urllib.request.Request(BASE+'/data/index.json?view=summary',headers={'Accept-Encoding':'gzip'})
with admin.open(summary_req,timeout=20) as summary_res:
 assert summary_res.status==200 and summary_res.headers.get('Content-Encoding')=='gzip'
 assert 'private' in (summary_res.headers.get('Cache-Control') or '')
 summary_etag=summary_res.headers.get('ETag')
 assert summary_etag
reval_req=urllib.request.Request(BASE+'/data/index.json?view=summary',headers={'Accept-Encoding':'gzip','If-None-Match':summary_etag})
try:
 admin.open(reval_req,timeout=20)
 raise AssertionError('Expected 304 Not Modified for cached summary index')
except urllib.error.HTTPError as err:
 assert err.code==304
partial_status,partial_notes=call(admin,'/data/index.json?view=summary&section=notes')
assert partial_status==200 and partial_notes.get('partial') is True and partial_notes['items'] and all(item['section']=='notes' for item in partial_notes['items'])
assert call(admin,'/data/articles-bundle?section=notes')[0]==400
bundle_req=urllib.request.Request(BASE+'/data/articles-bundle?section=learning',headers={'Accept-Encoding':'gzip'})
with admin.open(bundle_req,timeout=20) as bundle_res:
 assert bundle_res.status==200 and bundle_res.headers.get('Content-Encoding')=='gzip'
 bundle_etag=bundle_res.headers.get('ETag')
 assert bundle_etag
bundle_reval=urllib.request.Request(BASE+'/data/articles-bundle?section=learning',headers={'Accept-Encoding':'gzip','If-None-Match':bundle_etag})
try:
 admin.open(bundle_reval,timeout=20)
 raise AssertionError('Expected 304 Not Modified for cached learning bundle')
except urllib.error.HTTPError as err:
 assert err.code==304
bundle_status,learning_bundle=call(admin,'/data/articles-bundle?section=learning')
assert bundle_status==200 and learning_bundle.get('section')=='learning' and learning_bundle.get('articles')
index=call(admin,'/data/index.json')[1];allowed=next(item for item in index['items'] if item['section']=='notes');key=allowed['section']+'::'+allowed['category'];hidden=next(item for item in index['items'] if item['section']+'::'+item['category']!=key)
username='check_'+secrets.token_hex(4);pw=secrets.token_urlsafe(16)
assert call(admin,'/api/admin/users',{'action':'create','username':username,'password':pw,'permissions':{'visible':[key]}})[0]==200
user=next(user for user in call(admin,'/api/admin/users')[1]['users'] if user['username']==username)
try:
 assert call(guest,'/api/auth/login',{'username':username,'password':pw})[0]==200
 filtered=call(guest,'/data/index.json')[1]
 assert filtered['items'] and all(item['section']+'::'+item['category']==key for item in filtered['items'])
 guest_bundle_status,guest_bundle=call(guest,'/data/articles-bundle?section=learning')
 assert guest_bundle_status==200 and guest_bundle.get('articles')=={}
 for path in ['/data/articles/'+hidden['id']+'.json','/api/articles/'+hidden['id'],'/data/%61rticles/'+hidden['id']+'.json']:
  assert call(guest,path)[0]==403,path
 assert call(guest,'/api/admin/users')[0]==403
 assert call(guest,'/api/profile',{'name':'Hacker'})[0]==403
 assert call(guest,'/api/profile')[0]==200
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
  assert call(admin,'/api/admin/users',{'action':'update','id':paper_user['id'],'admin':False,'permissions':{'visible':['news::*']}})[0]==200
  news_filtered=call(paper_client,'/data/index.json')[1]['items']
  all_news=[item for item in index['items'] if item['section']=='news']
  assert len(news_filtered)==len(all_news) and len(all_news)>=2 and all(item['section']=='news' for item in news_filtered)
  assert call(paper_client,'/data/articles/'+allowed['id']+'.json')[0]==403
  assert call(admin,'/api/admin/users',{'action':'update','id':paper_user['id'],'admin':False,'permissions':{'visible':['news::综合']}})[0]==200
  legacy_news_filtered=call(paper_client,'/data/index.json')[1]['items']
  assert len(legacy_news_filtered)==len(all_news)
 finally:
  if paper_user:
   call(admin,'/api/admin/users',{'action':'delete','id':paper_user['id']})
 assert call(guest,'/api/state',{'key':'saved','value':{allowed['id']:True}})[0]==200
 tags={'local:'+allowed['id']:['待读','技术']}
 assert call(guest,'/api/state',{'key':'savedTags','value':tags})[0]==200
 assert call(guest,'/api/state',{'key':'savedTags','value':{'local:x':['x'*31]}})[0]==400
 assert call(guest,'/api/state',{'key':'accentTheme','value':'yellow'})[0]==200
 assert call(guest,'/api/state',{'key':'accentTheme','value':'invalid'})[0]==400
 assert call(guest,'/api/state',{'key':'papersFeatured','value':False})[0]==200
 for invalid_featured in ('false', 0, 1, None):
  assert call(guest,'/api/state',{'key':'papersFeatured','value':invalid_featured})[0]==400
 other=client();assert call(other,'/api/auth/login',{'username':username,'password':pw})[0]==200
 assert call(other,'/api/state')[1]['saved'][allowed['id']] is True
 assert call(other,'/api/state')[1]['savedTags']==tags
 assert call(other,'/api/state')[1]['accentTheme']=='yellow'
 assert call(other,'/api/state')[1]['papersFeatured'] is False
 assert 'papersFeatured' not in call(admin,'/api/state')[1]
 assert call(guest,'/api/state',{'key':'papersFeatured','value':True})[0]==200
 assert call(other,'/api/state')[1]['papersFeatured'] is True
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

# Guest access mirrors the existing Tourist user's category visibility and stays strictly read-only.
tourist_pw = secrets.token_urlsafe(16)
tourist_id = None
assert call(admin, '/api/admin/users', {'action': 'create', 'username': 'Tourist', 'password': tourist_pw, 'permissions': {'visible': [key, 'papers::智能体 Agent']}})[0] == 200
tourist_id = next(u for u in call(admin, '/api/admin/users')[1]['users'] if u['username'] == 'Tourist')['id']
try:
 guest_anon = client()
 status, home_html = call_raw(guest_anon, '/')
 home_text = home_html.decode('utf-8')
 assert status == 200 and 'home-page' in home_text and '"guest":true' in home_text and 'signed-out' not in home_text and 'href="/saved"' not in home_text
 status, saved_html = call_raw(guest_anon, '/saved')
 saved_text = saved_html.decode('utf-8')
 assert status == 200 and 'signed-out' in saved_text and '"guestEnabled":true' in saved_text
 assert call(guest_anon, '/data/index.json?view=summary&section=saved')[0] == 401
 status, login_html = call_raw(guest_anon, '/login')
 login_text = login_html.decode('utf-8')
 assert status == 200 and 'signed-out' in login_text and '"guestEnabled":true' in login_text
 admin_home_status, admin_home_html = call_raw(admin, '/login')
 assert admin_home_status == 200 and 'home-page' in admin_home_html.decode('utf-8') and '"guest":true' not in admin_home_html.decode('utf-8')
 status, me = call(guest_anon, '/api/auth/me')
 assert status == 200 and me['user']['guest'] is True and me['authenticated'] is False and me['guestEnabled'] is True
 assert call(guest_anon, '/api/profile')[0] == 200
 status, guest_full = call(guest_anon, '/data/index.json')
 assert status == 200 and guest_full['sources'] == [] and guest_full['items']
 allowed_set = {key, 'papers::智能体 Agent'}
 assert all(item['section'] + '::' + item['category'] in allowed_set for item in guest_full['items'])
 status, guest_sum = call(guest_anon, '/data/index.json?view=summary')
 assert status == 200 and all(item['section'] + '::' + item['category'] in allowed_set for item in guest_sum['items'])
 agent_paper = next(item for item in index['items'] if item['section'] == 'papers' and item['category'] == '智能体 Agent')
 cv_paper = next(item for item in index['items'] if item['section'] == 'papers' and item['category'] == '计算机视觉')
 assert call(guest_anon, '/data/articles/' + allowed['id'] + '.json')[0] == 200
 assert call(guest_anon, '/data/articles/' + agent_paper['id'] + '.json')[0] == 200
 assert call(guest_anon, '/data/articles/' + hidden['id'] + '.json')[0] == 403
 assert call(guest_anon, '/data/articles/' + cv_paper['id'] + '.json')[0] == 403
 assert call_raw(guest_anon, agent_img)[0] == 200
 assert call_raw(guest_anon, agent_img, method='HEAD')[0] == 200
 assert call_raw(guest_anon, agent_img)[1].startswith(b'\x89PNG')
 assert call_raw(guest_anon, cv_img)[0] == 403
 assert call_raw(guest_anon, cv_img, method='HEAD')[0] == 403
 # Updating Tourist permissions immediately updates guest visibility, while write flags never grant guest writes.
 assert call(admin, '/api/admin/users', {'action': 'update', 'id': tourist_id, 'admin': False, 'permissions': {'visible': [key], 'edit': True, 'create': True, 'delete': True}})[0] == 200
 updated_me = call(guest_anon, '/api/auth/me')[1]
 assert updated_me['user']['permissions'] == {'visible': [key], 'edit': False, 'create': False, 'delete': False}
 assert call(guest_anon, '/data/articles/' + agent_paper['id'] + '.json')[0] == 403
 assert call_raw(guest_anon, agent_img)[0] == 403
 assert call(guest_anon, '/api/state')[0] == 401
 assert call(guest_anon, '/api/state', {'key': 'saved', 'value': {}})[0] == 401
 assert call(guest_anon, '/api/profile', {'name': 'GuestHacker'})[0] == 401
 assert call(guest_anon, '/api/admin/users')[0] == 401
 assert call(guest_anon, '/api/admin/users', {'action': 'delete', 'id': 1})[0] == 401
 assert call(guest_anon, '/api/index/rebuild', {})[0] == 401
 assert call(guest_anon, '/api/articles/' + allowed['id'])[0] == 401
 assert call(guest_anon, '/api/articles/' + allowed['id'], {'body': 'nope'})[0] == 401
 assert call(guest_anon, '/api/articles/' + allowed['id'] + '/delete', {})[0] == 401
 assert call(guest_anon, '/api/articles', {'section': 'notes', 'category': allowed['category'], 'title': 'nope', 'body': 'x'})[0] == 401
 assert call(guest_anon, '/api/articles', {'section': 'saved', 'title': 'nope', 'category': '', 'body': 'x'})[0] == 401
 assert call(guest_anon, '/api/links/preview', {'url': 'https://example.com'})[0] == 401
 assert call(guest_anon, '/api/judge', {'problemId': allowed['id'], 'source': 'print(1)'})[0] == 401
 assert call(guest_anon, '/api/auth/password', {'currentPassword': 'x', 'password': 'y' * 12})[0] == 401
finally:
 if tourist_id:
  assert call(admin, '/api/admin/users', {'action': 'delete', 'id': tourist_id})[0] == 200
assert call(anon, '/data/index.json')[0] == 401
assert call(anon, '/api/profile')[0] == 401
print('PASS: Tourist guest mirroring, SSR home/login routes, live permission updates, strict read-only API enforcement, private fallback')
