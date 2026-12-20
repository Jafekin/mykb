<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/banner-dark.webp" />
    <img width="100%" alt="MyKB：以 Markdown 源文件为中心的自托管知识库，支持笔记、论文、新闻时间树、学习路径、面试题与手撕题、多账号权限与隔离代码评测。" src="assets/readme/banner-light.webp" />
  </picture>
</p>

<p align="center">
  <a href="#快速开始"><b>快速开始</b></a> |
  <a href="#核心功能">核心功能</a> |
  <a href="#接入自己的知识库">接入知识库</a> |
  <a href="docs/deployment.md">部署说明</a> |
  <a href="docs/auto-sync.md">自动同步</a> |
  <a href="#开发与检查">开发与检查</a>
</p>

<p align="center">
  <a href="https://github.com/Jafekin/mykb/actions/workflows/checks.yml"><img src="https://github.com/Jafekin/mykb/actions/workflows/checks.yml/badge.svg" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-b8331f" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Python-3.11%2B-1f1f1d" alt="Python 3.11+" />
  <img src="https://img.shields.io/badge/Node.js-20%2B-1f1f1d" alt="Node.js 20+" />
</p>

<h3 align="center">一个以 Markdown 源文件为中心的自托管知识库。</h3>

<p align="center">
  直接整理本地 Markdown 目录中的笔记、论文、新闻、学习路径、面试题与手撕题；支持浏览器编辑写回、多账号可见范围控制，以及按账号持久化收藏、进度与草稿。
</p>

<p align="center">
  <img width="100%" alt="MyKB 阅读视图：左侧分类与导航，中间 Markdown 正文、KaTeX 数学公式与对比表格，右侧本页目录与操作栏" src="assets/readme/showcase-main.webp" />
  <br />
  <sub>基于示例知识库生成的阅读界面：支持全文搜索、分类筛选、KaTeX 公式、代码高亮、目录联动与一键导出 Markdown。</sub>
</p>

## 核心功能

<table>
  <tr>
    <td width="50%">
      <img width="100%" alt="MyKB 浏览器内 Markdown 与所见即所得双模式编辑器" src="assets/readme/feature-editor.webp" />
      <br />
      <sub><b>浏览器直接编辑源文件。</b>支持所见即所得与 Markdown 源码双模式，保存时直接写回磁盘，修改前自动留存备份，删除后移入回收目录。</sub>
    </td>
    <td width="50%">
      <img width="100%" alt="MyKB 手撕题练习页：左侧题目与公式，右侧代码草稿编辑区与提交评测按钮" src="assets/readme/feature-practice.webp" />
      <br />
      <sub><b>代码练习与隔离评测。</b>右侧内置语法高亮编辑区、按账号持久化的草稿与代码下载；可选配 Linux + bubblewrap + PyTorch 隔离沙箱评测。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img width="100%" alt="MyKB 新闻时间树：按年-月与日期聚合新闻节点，左侧提供公司与主题标签筛选" src="assets/readme/feature-news.webp" />
      <br />
      <sub><b>新闻时间树与多维筛选。</b>自动解析文档顶部的发布时间、公司与标签，组织为「年-月 → 日期 → 条目」时间树，支持正序/倒序与多维过滤。</sub>
    </td>
    <td width="50%">
      <img width="100%" alt="MyKB 用户管理弹窗：配置新建、编辑、删除文档权限与按栏目和分类粒度的可见范围" src="assets/readme/feature-accounts.webp" />
      <br />
      <sub><b>账号隔离与服务端权限。</b>登录后才能访问正文；管理员可按用户分配新建、编辑、删除权限，以及全部分类或指定分类的可见范围。</sub>
    </td>
  </tr>
</table>

- **Markdown 文档管理**：以磁盘目录映射栏目与分类，支持全文搜索、分类筛选、最近修改时间、目录导航、离线可读的 KaTeX 公式与代码高亮。
- **个人收藏与外链卡片**：可收藏站内文档并打标签，或粘贴外链自动提取标题、简介与封面；没有封面时自动展示纯文字卡片。收藏、学习进度与草稿按账号保存在服务端 SQLite，并支持 JSON 导出。
- **阅读视觉与归档主页**：内置黑白目录、朱印暖纸与深色模式三套阅读主题，适配移动端布局；管理员可在首页直接编辑个人简介、关注方向与相关链接。

<details>
<summary>查看更多界面截图（登录页点阵波浪 / 朱印暖纸与深色模式 / 归档主页与收藏）</summary>
<br />
<p>
  <img width="100%" alt="MyKB 半调点阵波浪登录页、朱印暖纸主题与深色阅读模式对比" src="assets/readme/gallery-themes.webp" />
</p>
<p>
  <img width="100%" alt="MyKB 可编辑归档主页与个人收藏、外链卡片视图" src="assets/readme/gallery-home-saved.webp" />
</p>
</details>

## 快速开始

运行环境需要 **Linux**、**Python 3.11+**、**Node.js 20+** 与 **npm**。Python 服务端只依赖标准库；可选的在线评测需要额外环境。

```bash
git clone https://github.com/Jafekin/mykb.git
cd mykb
npm ci
npm run setup
npm run build
npm start
```

打开 **http://127.0.0.1:4173**。初始管理员账号为 `admin`，随机生成的初始密码保存在：

```bash
cat private/admin-initial-password.txt
```

登录后，点击右上角齿轮菜单修改密码或管理用户。

> [!NOTE]
> 每个实例都会独立生成随机初始密码，仓库不提供固定密码。`npm run setup` 会创建知识库目录并写入仓库自带的原创示例文档，已有文件不会被覆盖，不包含任何抓取的第三方文章。

## 接入自己的知识库

默认目录结构如下，六个顶层目录对应站内六个内容栏目：

```text
knowledge-base/
├── note/           # 笔记（默认按修改时间从新到旧排列）
├── 最新论文/
├── 新闻/
├── 学习路径/
├── 面试题/
└── 手撕题/
```

每个栏目下的子文件夹对应内容分类，直接放在栏目根目录中的文档归入「综合」。权限界面中的分类选项以实际导入的文件为准。

复制配置示例，按需修改路径、监听地址与站点名称：

```bash
cp config.example.json config.local.json
```

相对路径以项目根目录为基准，也可以用环境变量覆盖：

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `MYKB_CONTENT_ROOT` | 项目下的 `knowledge-base/` | 知识库源目录 |
| `MYKB_NOTES_ROOT` | 源目录下的 `note/` | 独立笔记目录 |
| `MYKB_HOST` | `127.0.0.1` | 监听地址 |
| `MYKB_PORT` | `4173` | 监听端口 |
| `MYKB_SITE_NAME` | `MyKB` | 网站名称 |
| `MYKB_SITE_LOGO` | `/logo.svg` | 网站图标路径 |

修改内容路径后需重新执行 `npm run build` 并重启服务；直接在磁盘增删 Markdown 后，管理员可点击右上角刷新图标在线重建索引。只修改前端资源时运行 `npm run build:ui` 即可。

## 工作流程与数据目录

MyKB 把磁盘 Markdown 源文件作为唯一内容来源，索引构建与运行时鉴权分离：

```mermaid
flowchart LR
    MD["knowledge-base/<br/>Markdown 源文件与附件"] --> Import["import_content.py<br/>增量签名与索引缓存"]
    Import --> Dist["dist/data/<br/>索引与正文缓存"]
    Dist --> Server["serve.py<br/>鉴权 · 分类校验 · 沙箱评测"]
    SQLite[("private/accounts.sqlite3<br/>账号 · 会话 · 收藏 · 进度")] <--> Server
    Server <--> Web(["浏览器工作台<br/>阅读 · 编辑 · 收藏 · 练习"])
    Server -->|"编辑前备份 / 删除回收"| Backup["content-backups/<br/>content-trash/"]
    MD -.->|"可选 auto_sync.py"| Git(["GitHub 私有仓库"])

    style MD fill:#141413,stroke:#52524e,color:#f6f6f3
    style Import fill:#272725,stroke:#787872,color:#f6f6f3
    style Dist fill:#272725,stroke:#787872,color:#f6f6f3
    style Server fill:#b8331f,stroke:#e06a4c,color:#fbfbf9
    style SQLite fill:#141413,stroke:#52524e,color:#f6f6f3
    style Web fill:#141413,stroke:#b8331f,color:#f6f6f3
    style Backup fill:#272725,stroke:#787872,color:#f6f6f3
    style Git fill:#272725,stroke:#787872,color:#f6f6f3
```

本地运行产生的数据与缓存分布如下（均已被 Git 忽略）：

| 目录 | 内容 |
| --- | --- |
| `private/` | SQLite 账号数据库、登录会话、个人收藏、学习进度与代码草稿 |
| `knowledge-base/` | Markdown 源文档与本地图片附件 |
| `content-backups/` | 每次浏览器编辑前保存的历史版本 |
| `content-trash/` | 删除的文档及原路径恢复清单 |
| `dist/` | 构建出的前端静态资源与文档索引缓存 |

> [!IMPORTANT]
> 备份时请先停止服务，再完整复制 `knowledge-base/`、`private/`、`content-backups/` 与 `content-trash/`。**不要只备份构建产物 `dist/`。**

## 权限、部署与扩展

### 账号与服务端权限

管理员始终拥有全部权限。普通用户可设为只读，或分别授予新建、编辑、删除权限；分类可见性可选「全部分类（包含今后新增的分类）」，也可按栏目与子分类逐项勾选。

所有权限均在服务端强制校验，覆盖索引、搜索、正文、附件与文档写接口——前端隐藏按钮仅作界面提示，不能替代接口校验。删除用户会同步清除其个人数据并撤销全部会话；修改密码同样会立即撤销已有会话。

### 内网部署与在线评测

服务默认仅监听 `127.0.0.1`。内网或 Tailscale 访问、systemd 用户服务模板、目录写权限、外链预览代理及安全边界见 [部署说明](docs/deployment.md)。MyKB 不是纯静态站点：登录鉴权、收藏持久化与源文件编辑都依赖 Python 服务，不能用 GitHub Pages 托管全部功能。

在线评测依赖 Linux、`bubblewrap`、systemd 用户服务及独立的 PyTorch 虚拟环境，对 CPU、内存、进程数、网络与超时施加隔离限制。依赖未就绪时会明确返回「评测环境未配置」，不会退回在宿主机直接执行提交代码。默认示例包含一道 ReLU 练习；内置评测定义覆盖 14 个算子与训练相关题型，新增可评测题目需匹配约定的接口与文件标识。

### 自动同步与索引缓存

按 [自动同步说明](docs/auto-sync.md) 可配置后台监听服务：知识库发生变更时自动重建索引、提交并推送到 **GitHub 私有仓库**。内容未变化时直接复用已有缓存，打开网页不会触发重建。同步脚本位于 [`scripts/auto_sync.py`](scripts/auto_sync.py)，systemd 模板位于 [`deploy/jkb-auto-sync.service.example`](deploy/jkb-auto-sync.service.example)。

## 开发与检查

```bash
npm ci
npx playwright install chromium
npm test
```

检查流程会新建临时目录，使用原创示例知识库与独立账号数据库启动隔离实例，结束后自动清理，**不会读取或修改正在使用的知识库与收藏**。用例覆盖强制登录、分类可见性、API 权限校验、用户增删、会话撤销与收藏跨浏览器恢复。如本机已有 Chromium，可通过 `CHROMIUM_PATH` 指定路径。

| 路径 | 说明 |
| --- | --- |
| [`src/`](src) | 前端页面、黑白/朱印/深色主题样式、归档主页、新闻时间树与编辑器 |
| [`scripts/serve.py`](scripts/serve.py) | HTTP 服务、服务端权限拦截、文档读写 API 与隔离评测调度 |
| [`scripts/accounts.py`](scripts/accounts.py) | 账号、scrypt 密码校验、会话与每用户个人数据存储 |
| [`scripts/import_content.py`](scripts/import_content.py) | Markdown 解析、新闻元数据提取、增量签名与索引生成 |
| [`scripts/link_metadata.py`](scripts/link_metadata.py) | 公开网页外链标题、摘要与封面元数据抓取 |
| [`scripts/auto_sync.py`](scripts/auto_sync.py) | 知识库变更监听、索引更新与私有仓库自动推送 |
| [`examples/`](examples) | 仓库内置的原创示例文档 |
| [`deploy/`](deploy) | systemd 用户服务配置示例 |
| [`docs/`](docs) | 部署与自动同步详细说明 |

欢迎提交 Issue 与 Pull Request，提交前请参阅 [贡献说明](CONTRIBUTING.md) 与 [安全说明](SECURITY.md)。

## 常见问题

**可以直接部署到 GitHub Pages 或纯静态托管平台吗？**<br />
不可以完整运行。登录鉴权、按账号保存收藏与进度、浏览器写回源文件、外链预览与在线评测都依赖 `scripts/serve.py` 提供的本地 Python 服务。

**在浏览器里编辑或误删文档，原文件会丢吗？**<br />
编辑保存前会自动把旧版本写入 `content-backups/`；删除操作不会直接抹除文件，而是连同原路径清单一起移入 `content-trash/`，方便人工恢复。

**不配置 PyTorch 和 bubblewrap 评测环境可以正常使用吗？**<br />
可以。除「手撕题」里的在线提交评测会提示「评测环境未配置」外，文档阅读、搜索、编辑、草稿保存、收藏、新闻时间树与多账号权限都不依赖评测环境。

**直接在磁盘上增删 Markdown 后，页面怎么同步更新？**<br />
管理员点击页面右上角的刷新图标即可触发在线重建索引；也可以在命令行执行 `python3 scripts/import_content.py`，或按 [自动同步说明](docs/auto-sync.md) 启用后台监听。

## 许可与内容来源

应用代码与仓库中的原创示例采用 [MIT License](LICENSE)。用户自行导入的文档、图片与外链文章保留各自原有权利，不因导入 MyKB 而改变许可。本项目不分发个人知识库，也不代表任何第三方内容网站。
