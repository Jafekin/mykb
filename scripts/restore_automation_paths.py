from pathlib import Path
import shutil
root=Path('/vol00/WDC SN350QE 2TB_1/07_知识库')
task=root/'.automation/hf-daily-papers'
backup=Path('/home/jafekin/mykb/private/automation-backups/20261014')
backup.mkdir(parents=True,exist_ok=True)
for name in ['run.sh','prompt.txt']:
    p=task/name
    if not (backup/name).exists():shutil.copy2(p,backup/name)
    text=p.read_text().replace('/media/jafekin/Archive/07_知识库',str(root)).replace('100.64.0.29','100.64.0.43')
    text=text.replace('/home/jafekin/.local/bin/codex','/usr/local/bin/codex')
    if name=='run.sh':
        if 'export HTTP_PROXY=' not in text:
            text=text.replace('export TZ=Asia/Shanghai','export TZ=Asia/Shanghai\nexport HTTP_PROXY=http://127.0.0.1:10808\nexport HTTPS_PROXY=http://127.0.0.1:10808\nexport ALL_PROXY=http://127.0.0.1:10808\nexport NO_PROXY=localhost,127.0.0.1,::1,10.66.0.1,10.66.0.2,100.64.0.43\nexport http_proxy="$HTTP_PROXY" https_proxy="$HTTPS_PROXY" all_proxy="$ALL_PROXY" no_proxy="$NO_PROXY"')
        text=text.replace('--cd "$root" --color never','--cd "$root" --add-dir /home/jafekin/mykb --color never')
        text=text.replace('echo "Finished:', 'if [ "$result" -eq 0 ]; then\n  /usr/bin/python3 /home/jafekin/mykb/scripts/rebuild_index_authenticated.py || result=$?\nfi\necho "Finished:')
    else:
        text=text.replace('批量完成后按技能调用 POST http://100.64.0.43:4173/api/index/rebuild，',
          '批量完成后运行 python3 /home/jafekin/mykb/scripts/rebuild_index_authenticated.py，通过短期本机认证调用索引重建 API（不输出令牌），')
    p.write_text(text)
ignore=root/'.gitignore'
if not (backup/'.gitignore').exists():shutil.copy2(ignore,backup/'.gitignore')
text=ignore.read_text()
for pattern in ['/.automation/hf-daily-papers/logs/','/.automation/hf-daily-papers/run.lock']:
    if pattern not in text.splitlines():text+='\n'+pattern+'\n'
ignore.write_text(text)
skill=Path('/home/jafekin/.codex/skills/jkb-documents/SKILL.md')
skill.write_text(skill.read_text().replace('/media/jafekin/Archive/07_知识库',str(root)).replace('100.64.0.29','100.64.0.43'))
print('路径、代理和认证索引调用已适配，保留739900日期基准')
