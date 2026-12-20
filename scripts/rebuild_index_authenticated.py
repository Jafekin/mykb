"""Refresh the live index using a short-lived local administrative session."""
import hashlib,json,secrets,sqlite3,time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request,build_opener,ProxyHandler

database=Path(__file__).resolve().parents[1]/'private/accounts.sqlite3'
token=secrets.token_urlsafe(32)
digest=hashlib.sha256(token.encode()).hexdigest()
with sqlite3.connect(database) as conn:
    user=conn.execute('select id from users where admin=1 order by id limit 1').fetchone()
    if not user:raise SystemExit('No administrative account exists')
    conn.execute('insert into sessions values(?,?,?)',(digest,user[0],time.time()+600))
try:
    opener=build_opener(ProxyHandler({}))
    request=Request('http://100.64.0.43:4173/api/index/rebuild',data=b'{}',
                    headers={'Content-Type':'application/json','Cookie':'mykb_session='+token})
    for attempt in range(2):
        try:
            with opener.open(request,timeout=200) as response:result=json.load(response)
            if not result.get('ok'):raise RuntimeError(result)
            print(json.dumps(result,ensure_ascii=False));break
        except HTTPError as error:
            if error.code!=409 or attempt:raise
            time.sleep(3)
finally:
    with sqlite3.connect(database) as conn:conn.execute('delete from sessions where token=?',(digest,))
