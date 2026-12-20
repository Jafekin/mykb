"""Local accounts, expiring cookie sessions and per-user persistent data."""
import hashlib, hmac, json, secrets, sqlite3, time, re
from pathlib import Path
from http.cookies import SimpleCookie
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
DB = ROOT / 'private' / 'accounts.sqlite3'
FIELDS = ('edit', 'create', 'delete')
GUEST_TEMPLATE_USERNAME = 'Tourist'

def default_profile(site_name='MyKB'):
    clean_site = str(site_name or 'MyKB').strip().replace('‘', '’')
    is_jafekin = 'jafekin' in clean_site.lower()
    if is_jafekin:
        return {
            'name': 'Jiahui Chen',
            'eyebrow': '@JAFEKIN · BUAA M.ENG · DLUT B.ENG',
            'tagline': 'Building AI agent tooling, developer workflows, knowledge tools & robots.',
            'motto': 'Hope everyone gets better.',
            'aboutMe': '',
            'aboutSite': '',
            'focusAreas': [
                'PYTHON',
                'TYPESCRIPT',
                'C/C++',
                'PYTORCH',
                'VUE',
                'NODE.JS',
                'DJANGO',
                'NEO4J',
                'ROS',
                'STM32',
                'QT',
            ],
            'projects': [
                {
                    'name': 'colab-mcp',
                    'desc': '给 AI 智能体的 Colab 本地终端',
                    'tags': 'PY · MCP',
                    'url': 'https://github.com/Jafekin/colab-mcp',
                },
                {
                    'name': 'font_agent',
                    'desc': '古籍与古文字识别分析智能体',
                    'tags': 'PY · GRAPHRAG',
                    'url': 'https://github.com/Jafekin/font_agent',
                },
                {
                    'name': 'mykb',
                    'desc': '自托管 Markdown 知识库，即本站',
                    'tags': 'JS · HERE',
                    'url': 'https://github.com/Jafekin/mykb',
                },
                {
                    'name': 'ccf-academic-writing',
                    'desc': 'CCF-A 中文学术写作 Skill 与 Linter',
                    'tags': 'PY · LINT',
                    'url': 'https://github.com/Jafekin/ccf-academic-writing',
                },
                {
                    'name': 'AlphaMeow',
                    'desc': '海思赛道智慧象棋视觉与机械臂',
                    'tags': 'C · ROBOTICS',
                    'url': 'https://github.com/Jafekin/AlphaMeow',
                },
                {
                    'name': 'llm_robot',
                    'desc': '基于 LLM 与 ROS 的机器人任务规划',
                    'tags': 'PY · ROS',
                    'url': 'https://github.com/Jafekin/llm_robot',
                },
                {
                    'name': 'Ascend_YOLOv8Lite',
                    'desc': '昇腾轻量级海洋小目标检测',
                    'tags': 'PY · ASCEND',
                    'url': 'https://github.com/Jafekin/Ascend_YOLOv8Lite',
                },
            ],
            'links': [
                {'label': 'GitHub', 'url': 'https://github.com/Jafekin'},
                {'label': 'jafekin0831@gmail.com', 'url': 'mailto:jafekin0831@gmail.com'},
            ],
        }
    return {
        'name': clean_site,
        'eyebrow': 'PRIVATE MARKDOWN ARCHIVE',
        'tagline': 'Personal notes, papers, algorithms & engineering archive.',
        'motto': '',
        'aboutMe': '',
        'aboutSite': '',
        'focusAreas': ['NOTES', 'PAPERS', 'NEWS', 'PATHS', 'INTERVIEW', 'CODE'],
        'projects': [],
        'links': [],
    }

def normalize_profile(payload, site_name='MyKB'):
    if not isinstance(payload, dict):
        raise ValueError('个人简介格式无效')
    base = default_profile(site_name)
    def clean_text(key, max_len, required=False):
        raw = payload.get(key, base[key])
        if not isinstance(raw, str):
            raise ValueError('简介内容必须为文本')
        text = raw.replace('\r\n', '\n').strip()
        if required and not text:
            raise ValueError('名称不能为空')
        if len(text) > max_len:
            raise ValueError(f'内容长度不能超过 {max_len} 字')
        return text
    name = clean_text('name', 80, required=True)
    eyebrow = clean_text('eyebrow', 80) or base['eyebrow']
    tagline = clean_text('tagline', 160)
    motto = clean_text('motto', 60)
    about_me = clean_text('aboutMe', 4000)
    about_site = clean_text('aboutSite', 4000)
    raw_focus = payload.get('focusAreas', base['focusAreas'])
    if isinstance(raw_focus, str):
        raw_focus = [part.strip() for part in re.split(r'[,，、\n]+', raw_focus) if part.strip()]
    if not isinstance(raw_focus, list) or len(raw_focus) > 16:
        raise ValueError('关注方向最多 16 项')
    focus_areas = []
    for entry in raw_focus:
        if not isinstance(entry, str):
            raise ValueError('关注方向格式无效')
        cleaned = entry.strip()
        if not cleaned:
            continue
        if len(cleaned) > 40:
            raise ValueError('单个关注方向不能超过 40 字')
        if cleaned not in focus_areas:
            focus_areas.append(cleaned)
    raw_projects = payload.get('projects', base['projects'])
    if not isinstance(raw_projects, list) or len(raw_projects) > 8:
        raise ValueError('精选项目最多 8 条')
    projects = []
    for entry in raw_projects:
        if not isinstance(entry, dict):
            raise ValueError('项目格式无效')
        p_name = str(entry.get('name', '')).strip()
        p_desc = str(entry.get('desc', '')).strip()
        p_tags = str(entry.get('tags', '')).strip()
        p_url = str(entry.get('url', '')).strip()
        if not p_name and not p_url:
            continue
        if not p_name or len(p_name) > 40:
            raise ValueError('项目名称需为 1–40 字')
        if len(p_desc) > 60:
            raise ValueError('项目简介不能超过 60 字')
        if len(p_tags) > 24:
            raise ValueError('项目标签不能超过 24 字')
        scheme = urlsplit(p_url).scheme.lower()
        if scheme not in ('http', 'https') or len(p_url) > 500:
            raise ValueError('项目链接仅支持 http(s)')
        projects.append({'name': p_name, 'desc': p_desc, 'tags': p_tags, 'url': p_url})
    raw_links = payload.get('links', base['links'])
    if not isinstance(raw_links, list) or len(raw_links) > 10:
        raise ValueError('相关链接最多 10 条')
    links = []
    for entry in raw_links:
        if not isinstance(entry, dict):
            raise ValueError('链接格式无效')
        label = str(entry.get('label', '')).strip()
        url = str(entry.get('url', '')).strip()
        if not label and not url:
            continue
        if not label or len(label) > 60:
            raise ValueError('链接名称需为 1–60 字')
        scheme = urlsplit(url).scheme.lower()
        if scheme not in ('http', 'https', 'mailto') or len(url) > 500:
            raise ValueError('链接地址仅支持 http(s) 或 mailto')
        links.append({'label': label, 'url': url})
    return {
        'name': name,
        'eyebrow': eyebrow,
        'tagline': tagline,
        'motto': motto,
        'aboutMe': about_me,
        'aboutSite': about_site,
        'focusAreas': focus_areas,
        'projects': projects,
        'links': links,
    }

def connect():
    conn = sqlite3.connect(DB, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    return conn

def password_hash(password):
    if not isinstance(password, str) or not 10 <= len(password) <= 256:
        raise ValueError('密码长度应为 10–256 个字符')
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()
    return salt + ':' + digest

def verify(password, stored):
    try:
        salt, digest = stored.split(':')
        actual = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1).hex()
        return hmac.compare_digest(actual, digest)
    except (ValueError, AttributeError): return False

def initialize():
    DB.parent.mkdir(mode=0o700, exist_ok=True)
    with connect() as conn:
        conn.executescript('''
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, permissions TEXT NOT NULL, created REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS state(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(user_id,key));
        CREATE TABLE IF NOT EXISTS site_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        ''')
        if not conn.execute('SELECT 1 FROM users LIMIT 1').fetchone():
            password = secrets.token_urlsafe(18)
            conn.execute('INSERT INTO users(username,password,admin,permissions,created) VALUES(?,?,?,?,?)', ('admin',password_hash(password),1,json.dumps({'visible':None,'edit':True,'create':True,'delete':True}),time.time()))
            path = DB.parent / 'admin-initial-password.txt'
            path.write_text('账号：admin\n初始密码：' + password + '\n请登录后在账号菜单中修改密码。\n')
            path.chmod(0o600)
    DB.chmod(0o600)

def public_user(row):
    return {'id':row['id'], 'username':row['username'], 'admin':bool(row['admin']), 'permissions':json.loads(row['permissions'])}

def guest_user():
    with connect() as conn:
        row = conn.execute(
            'SELECT * FROM users WHERE username=?',
            (GUEST_TEMPLATE_USERNAME,),
        ).fetchone()
    if not row:
        return None
    perms = json.loads(row['permissions'])
    return {
        'id': 0,
        'username': row['username'],
        'admin': False,
        'guest': True,
        'permissions': {
            'visible': None if row['admin'] else perms.get('visible'),
            'edit': False,
            'create': False,
            'delete': False,
        },
    }

def session_user(cookie):
    try:
        jar = SimpleCookie(); jar.load(cookie or '')
        token = jar['mykb_session'].value
    except (KeyError, TypeError): return None
    with connect() as conn:
        row=conn.execute('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token=? AND expires>?',(hashlib.sha256(token.encode()).hexdigest(),time.time())).fetchone()
    return public_user(row) if row else None

def login(username, password):
    if not isinstance(username,str) or not isinstance(password,str) or len(password)>256: return None
    with connect() as conn:
        row=conn.execute('SELECT * FROM users WHERE username=?',(username.strip(),)).fetchone()
        # Perform password work even for unknown accounts.
        if not verify(password, row['password'] if row else '00'*16+':'+'00'*64): return None
        token=secrets.token_urlsafe(32)
        conn.execute('DELETE FROM sessions WHERE expires<?',(time.time(),))
        conn.execute('INSERT INTO sessions VALUES(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),row['id'],time.time()+7*86400))
    return token, public_user(row)

def logout(cookie):
    try:
        jar=SimpleCookie();jar.load(cookie or '')
        with connect() as conn: conn.execute('DELETE FROM sessions WHERE token=?',(hashlib.sha256(jar['mykb_session'].value.encode()).hexdigest(),))
    except (KeyError, TypeError): pass

def visible(user, item):
    allowed=user['permissions'].get('visible')
    if user['admin'] or allowed is None:
        return True
    section = item.get('section', '')
    if section + '::*' in allowed:
        return True
    if section == 'news' and any(isinstance(entry, str) and entry.startswith('news::') for entry in allowed):
        return True
    return section + '::' + item.get('category', '') in allowed

def may(user, action):
    if user.get('guest'):
        return False
    return user['admin'] or user['permissions'].get(action) is True

def normalize_permissions(value):
    if not isinstance(value,dict): raise ValueError('权限设置无效')
    allowed=value.get('visible')
    if allowed is not None and (not isinstance(allowed,list) or len(allowed)>2000 or any(not isinstance(v,str) or len(v)>200 for v in allowed)):
        raise ValueError('可见分类设置无效')
    return {'visible':allowed, **{key:value.get(key) is True for key in FIELDS}}

def manage(payload, actor):
    action=payload.get('action')
    with connect() as conn:
        if action=='create':
            username=payload.get('username','')
            if not isinstance(username,str) or not re.fullmatch(r'[A-Za-z0-9_\-.]{3,40}', username): raise ValueError('用户名需为 3–40 位字母、数字、下划线、点或横线')
            try:
                conn.execute('INSERT INTO users(username,password,admin,permissions,created) VALUES(?,?,?,?,?)',(username,password_hash(payload.get('password')),int(payload.get('admin') is True),json.dumps(normalize_permissions(payload.get('permissions',{}))),time.time()))
            except sqlite3.IntegrityError: raise ValueError('用户名已存在')
        elif action in ('update','delete'):
            target=conn.execute('SELECT * FROM users WHERE id=?',(payload.get('id'),)).fetchone()
            if not target: raise ValueError('用户不存在')
            if target['id']==actor['id'] and (action=='delete' or not payload.get('admin',bool(target['admin']))): raise ValueError('不能删除或取消自己的管理员权限')
            if action=='delete': conn.execute('DELETE FROM users WHERE id=?',(target['id'],))
            else:
                conn.execute('UPDATE users SET admin=?,permissions=? WHERE id=?',(int(payload.get('admin') is True),json.dumps(normalize_permissions(payload.get('permissions',{}))),target['id']))
                if payload.get('password'):
                    conn.execute('UPDATE users SET password=? WHERE id=?',(password_hash(payload['password']),target['id']))
                    conn.execute('DELETE FROM sessions WHERE user_id=?',(target['id'],))
        else: raise ValueError('操作无效')
    return {'message':'用户设置已保存'}

def users():
    with connect() as conn: return [public_user(row) for row in conn.execute('SELECT * FROM users ORDER BY id')]

def read_state(user):
    if not user or user.get('guest'):
        return {}
    with connect() as conn: return {row['key']:json.loads(row['value']) for row in conn.execute('SELECT key,value FROM state WHERE user_id=?',(user['id'],))}

def write_state(user,key,value):
    if not user or user.get('guest'):
        raise ValueError('请先登录')
    if key not in ('saved','savedTags','externalBookmarks','progress','last','legacyImported','accentTheme','learningOrder','papersFeatured') and not re.fullmatch(r'draft\.[\w-]{1,100}',key or ''): raise ValueError('数据类型无效')
    if key == 'learningOrder':
        if not isinstance(value, list) or len(value) > 10000 or any(not isinstance(identity, str) or not re.fullmatch(r'[a-f0-9]{16}', identity) for identity in value) or len(set(value)) != len(value):
            raise ValueError('学习路径顺序格式无效')
    if key=='accentTheme' and value not in ('blue','yellow'): raise ValueError('主题色无效')
    if key=='papersFeatured' and not isinstance(value, bool): raise ValueError('今日精选设置无效')
    if key in ('saved','progress') and not isinstance(value,dict): raise ValueError('收藏或进度格式无效')
    if key=='savedTags':
        if not isinstance(value,dict) or len(value)>10000: raise ValueError('收藏标签格式无效')
        for item_id,tags in value.items():
            if not isinstance(item_id,str) or len(item_id)>200 or not item_id.startswith(('local:','external:')) or not isinstance(tags,list) or len(tags)>20 or any(not isinstance(tag,str) or not tag.strip() or len(tag)>30 for tag in tags): raise ValueError('收藏标签内容无效')
    if key=='externalBookmarks':
        if not isinstance(value,list) or len(value)>3000: raise ValueError('外链收藏格式无效')
        for item in value:
            if not isinstance(item,dict) or any(not isinstance(item.get(name,''),str) for name in ('id','url','title','description','image','favicon')): raise ValueError('外链内容无效')
            tags=item.get('tags',[])
            if not isinstance(tags,list) or len(tags)>20 or any(not isinstance(tag,str) or not tag.strip() or len(tag)>30 for tag in tags): raise ValueError('外链标签无效')
    if key.startswith('draft.') and not isinstance(value,str): raise ValueError('草稿格式无效')
    serialized=json.dumps(value,ensure_ascii=False)
    if len(serialized.encode())>800000: raise ValueError('个人数据过大，请下载备份')
    with connect() as conn:
        conn.execute('INSERT INTO state VALUES(?,?,?) ON CONFLICT(user_id,key) DO UPDATE SET value=excluded.value',(user['id'],key,serialized))

def read_profile(site_name='MyKB'):
    with connect() as conn:
        row = conn.execute('SELECT value FROM site_settings WHERE key=?', ('home_profile',)).fetchone()
    if not row:
        return default_profile(site_name)
    try:
        return normalize_profile(json.loads(row['value']), site_name)
    except (ValueError, TypeError):
        return default_profile(site_name)

def write_profile(payload, site_name='MyKB'):
    profile = normalize_profile(payload, site_name)
    serialized = json.dumps(profile, ensure_ascii=False)
    with connect() as conn:
        conn.execute('INSERT INTO site_settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', ('home_profile', serialized))
    return profile
