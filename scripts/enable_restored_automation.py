import subprocess,tempfile,os
from datetime import datetime,timedelta
from zoneinfo import ZoneInfo
def table():
    result=subprocess.run(['crontab','-l'],capture_output=True,text=True)
    if result.returncode and 'no crontab' not in result.stderr:raise RuntimeError(result.stderr)
    return result.stdout
original=table()
lines=[line for line in original.splitlines() if 'jkb-hf-weekly-papers' not in line]
lines.append("0 8 * * * /bin/bash '/vol00/WDC SN350QE 2TB_1/07_知识库/.automation/hf-daily-papers/run.sh' # jkb-hf-weekly-papers; every 3 days from 2026-10-11")
if table()!=original:raise SystemExit('Crontab changed concurrently; no update installed')
subprocess.run(['crontab','-'],input='\n'.join(lines)+'\n',text=True,check=True)
subprocess.run(['systemctl','--user','daemon-reload'],check=True)
subprocess.run(['systemctl','--user','enable','--now','jkb-auto-sync.service'],check=True)
now=datetime.now(ZoneInfo('Asia/Shanghai'))
next_run=now.replace(hour=8,minute=0,second=0,microsecond=0)
while next_run<=now or (next_run.date().toordinal()-739900)%3:
    next_run+=timedelta(days=1)
print('Next scheduled Weekly Papers run:',next_run.isoformat())
