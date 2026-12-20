# 飞牛 JKB 恢复记录

日期：2026-10-13（北京时间）。

网站内网入口：`http://100.64.0.43:4173`，仅监听当前 Tailscale 地址。

恢复来源 `/vol00/Elements_SE_SSD_2/home/jafekin/mykb/`，完整保留源码、Git、原未提交改动、private、编辑备份、回收站和已构建前端。未复制旧 node_modules 或 Python 3.13 venv；目前复用已构建前端，无需 Node 即可运行网站。后续修改前端时需安装 Node >=20 并按锁文件重建依赖。

当前正式知识库为 `/vol00/Elements_SE_SSD_1/07_知识库/`，网站编辑、索引和新增文章直接使用原盘。当前账号已通过原盘实际创建、读写、删除测试，无需执行 sudo remount。临时工作副本在逐文件 SHA-256 核对、确认没有独有或不同文件后已清理；以原盘内容为准。

6 个原账号、21 条个人状态记录与旧库逐行相同；账号数据库 integrity_check 通过。1769 篇文档已重建索引。

用户服务 `~/.config/systemd/user/mykb.service` 已启用，linger=yes，服务绑定当前 Tailscale 地址；地址未出现时启动失败并每 10 秒重试。保持原文件系统保护，ReadWritePaths 开放项目、原知识库目录和 /tmp；启动前核对原知识库标志文件及写权限。外链预览代理环境沿用原 EnvironmentFile。

评测重新建立 Python 3.11 venv，安装旧版本 torch 2.9.0、numpy 2.2.4。bubblewrap 使用当前安装的 Codex 0.162.1 内置程序，入口 `~/.local/bin/bwrap`；升级或清理 /opt/codex/0.162.1 前需迁移此依赖。保留无网络命名空间、systemd 用户 scope、CPU/时间/内存/进程限制。

切回原盘后已通过首页、个人状态、文章源文、图片、新建/编辑/删除，以及 ReLU 隔离评测。测试未重置原密码；短期测试会话和临时文章、备份、回收站记录均已移除。完成验收后清理了临时测试脚本、结果和切换脚本。

当前未恢复公网 VPS Caddy 回源、Git 自动推送与 Weekly Papers 定时任务。公开域名需要在后续网络步骤改为当前 Tailscale 地址。未执行整机重启验收。旧系统原始项目及配置仍位于 `/vol00/Elements_SE_SSD_2/home/jafekin/mykb/`。

## Git 与 Weekly Papers 自动任务（2026-10-14）

GitHub gh 登录已恢复，已核实 Jafekin/jkb 为私有仓库。jkb-auto-sync 用户服务已启用；实际自动提交和推送成功，本地与 origin/main 一致。仅使用正式知识库目录。

论文 cron 保留原基准：2026-10-11 起每三天北京时间 08:00；下一次 2026-10-14 08:00，随后 10-17。已修复路径、Codex 路径、代理和认证索引重建。任务使用 flock 防并行；日志和抓取缓存仅留本机，不纳入 Git。

恢复验证的全量手工补跑仍在运行，已读取 W41/W42 共 182 篇不同论文，发现 173 篇待补。此处不代表论文全部生成完成。运行日志：/vol00/Elements_SE_SSD_1/07_知识库/.automation/hf-daily-papers/logs/2026-10-14_00-42-55.log；结束状态与总结在同目录。

## 挂载名变化修复（2026-10-14）

磁盘挂载目录改为 /vol00/WDC SN350QE 2TB_1 后，旧 Elements_SE_SSD_1 路径不存在，导致网站和Git同步的ExecStartPre失败。已修正config.local.json、两项用户服务、ReadWritePaths、论文runner/prompt、cron及JKB技能引用；systemd和cron正确引用含空格的路径。公网首页200，索引1942篇文档（论文1467），自动同步active。原配置备份在private/mount-path-fix-20261014。
