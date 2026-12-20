"""Internal static server and sandboxed Python judge."""
import argparse, collections, hashlib, html as html_lib, json, os, re, resource, shutil, sys, subprocess, tempfile, threading, time
from datetime import datetime, timezone, timedelta
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit, unquote, urljoin, parse_qs, quote
import posixpath
import gzip
from http_compression import accepts_gzip
import accounts
import personal_documents

from judge_tests import TESTS
from link_metadata import fetch_link_metadata
from config import CONTENT_ROOT, NOTES_ROOT, HOST, PORT, SITE_NAME, SITE_LOGO

CONTENT_SOURCE = CONTENT_ROOT
NOTES_SOURCE = NOTES_ROOT
SECTION_SOURCES = {
    "interview": (CONTENT_SOURCE / "面试题", "02-面试题"),
    "problems": (CONTENT_SOURCE / "手撕题", "03-手撕题"),
    "learning": (CONTENT_SOURCE / "学习路径", "01-学习路径"),
    "papers": (CONTENT_SOURCE / "最新论文", "04-论文"),
    "news": (CONTENT_SOURCE / "新闻", "05-新闻"),
    "notes": (NOTES_SOURCE, "notes"),
}
NAV_SECTIONS = (
    ("notes", "笔记"),
    ("papers", "最新论文"),
    ("news", "新闻"),
    ("learning", "学习路径"),
    ("interview", "面试题"),
    ("problems", "手撕题"),
    ("saved", "我的收藏"),
)
SPA_ROUTES = frozenset(("/", "/login", "/index.html", "/interview", "/problems", "/learning", "/papers", "/news", "/notes", "/saved"))
HASHED_ASSET_RE = re.compile(r"^/assets/(?:fonts/|.+-[A-Za-z0-9]{8}\.(?:js|css)$)")
EDIT_LOCK = threading.Lock()

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT / "dist"
VENV = PROJECT / ".judge-venv"
INDEX = ROOT / "data" / "index.json"
INDEX_HTML = ROOT / "index.html"
MAX_SOURCE = 64 * 1024
MAX_OUTPUT = 64 * 1024
TIMEOUT = 8
CONCURRENCY = threading.BoundedSemaphore(2)
RATE_LOCK = threading.Lock()
RATE = collections.defaultdict(collections.deque)
INDEX_CACHE_LOCK = threading.Lock()
INDEX_CACHE = {"key": None, "bundle": None}
HTML_CACHE_LOCK = threading.Lock()
HTML_CACHE = {"mtime": None, "text": None, "article_preloads": ""}
SUMMARY_CACHE_MAX = 32
ARTICLE_BUNDLE_CACHE_MAX = 16
MAX_LEARNING_BUNDLE_ARTICLES = 40
MAX_LEARNING_BUNDLE_BYTES = 512 * 1024
MAX_BOOTSTRAP_LEARNING_BYTES = 256 * 1024
MAX_BOOTSTRAP_ARTICLE_BYTES = 128 * 1024
BJ_TZ = timezone(timedelta(hours=8))

def cached_index_bundle():
    with INDEX_CACHE_LOCK:
        stat = INDEX.stat()
        key = (stat.st_mtime_ns, stat.st_size)
        if INDEX_CACHE["key"] != key or INDEX_CACHE["bundle"] is None:
            raw = json.loads(INDEX.read_text(encoding="utf-8"))
            raw_items = raw.get("items", [])
            items_by_id = {item["id"]: item for item in raw_items}
            summary_items = [{k: v for k, v in item.items() if k != "search"} for item in raw_items]
            summary_by_id = {item["id"]: item for item in summary_items}
            raw_paths = raw.get("paths", {})
            alias_paths = {
                path: item_id
                for path, item_id in raw_paths.items()
                if items_by_id.get(item_id, {}).get("path") != path
            }
            INDEX_CACHE["key"] = key
            INDEX_CACHE["bundle"] = {
                "revision": f"{stat.st_mtime_ns}-{stat.st_size}",
                "raw": raw,
                "items_by_id": items_by_id,
                "summary_items": summary_items,
                "summary_by_id": summary_by_id,
                "alias_paths": alias_paths,
                "problems": {item["id"]: item for item in raw_items if item["section"] == "problems"},
                "summary_cache": collections.OrderedDict(),
                "summary_cache_lock": threading.Lock(),
                "article_bundle_cache": collections.OrderedDict(),
                "article_bundle_cache_lock": threading.Lock(),
            }
        return INDEX_CACHE["bundle"]

def cached_html_bundle():
    with HTML_CACHE_LOCK:
        mtime = INDEX_HTML.stat().st_mtime_ns
        if HTML_CACHE["mtime"] != mtime or HTML_CACHE["text"] is None:
            HTML_CACHE["mtime"] = mtime
            HTML_CACHE["text"] = INDEX_HTML.read_text(encoding="utf-8")
            assets_dir = ROOT / "assets"
            preload_tags = []
            if assets_dir.is_dir():
                renderer_js = sorted(
                    p.name for p in assets_dir.glob("markdown-renderer-*.js")
                )
                katex_css = sorted(
                    p.name for p in assets_dir.glob("katex-*.css")
                )
                if renderer_js:
                    preload_tags.append(
                        f'<link rel="modulepreload" href="/assets/{renderer_js[0]}" />'
                    )
                if katex_css:
                    preload_tags.append(
                        f'<link rel="preload" as="style" href="/assets/{katex_css[0]}" />'
                    )
            HTML_CACHE["article_preloads"] = "\n    ".join(preload_tags)
        return HTML_CACHE["text"], HTML_CACHE["article_preloads"]

def cached_index_html():
    return cached_html_bundle()[0]

def ordered_learning_items(items, learning_order):
    order = {
        item_id: position
        for position, item_id in enumerate(learning_order or [])
        if isinstance(item_id, str)
    }
    return sorted(
        (item for item in items if item.get("section") == "learning" and not item.get("isIndex")),
        key=lambda item: (order.get(item["id"], float("inf")), item.get("path", "")),
    )

def invalidate_index_cache():
    with INDEX_CACHE_LOCK:
        INDEX_CACHE["key"] = None
        INDEX_CACHE["bundle"] = None

def load_problems():
    return cached_index_bundle()["problems"]

PROBLEMS = load_problems()

def cached_problems():
    return cached_index_bundle()["problems"]

def is_recent_paper_item(item):
    if item.get("section") != "papers":
        return False
    match = re.match(r"^(\d{4}-\d{2}-\d{2})", str(item.get("date") or ""))
    if not match:
        return False
    try:
        published = datetime.strptime(match.group(1), "%Y-%m-%d").date()
    except ValueError:
        return False
    today = datetime.now(BJ_TZ).date()
    delta = (today - published).days
    return 0 <= delta <= 6

def user_visibility_key(user):
    allowed = user["permissions"].get("visible")
    if user["admin"] or allowed is None:
        return "ALL"
    return hashlib.sha256(json.dumps(sorted(allowed), separators=(",", ":")).encode()).hexdigest()[:16]

def user_personal_hash(personal):
    return hashlib.sha256(
        json.dumps([(item["id"], item["modifiedAt"]) for item in personal], separators=(",", ":")).encode()
    ).hexdigest()[:16]

def user_index_meta(user, bundle, personal):
    vis_key = user_visibility_key(user)
    p_hash = user_personal_hash(personal)
    version = hashlib.sha256(
        f"{bundle['revision']}:{int(user['admin'])}:{vis_key}:{p_hash}".encode()
    ).hexdigest()[:20]
    allowed = user["permissions"].get("visible")
    if user["admin"] or allowed is None:
        visible_items = bundle["summary_items"]
        visible_sections = [
            key
            for key, _ in NAV_SECTIONS
            if not (user.get("guest") and key == "saved")
        ]
    else:
        visible_items = [item for item in bundle["summary_items"] if accounts.visible(user, item)]
        present_sections = {item["section"] for item in visible_items}
        visible_sections = [
            key for key, _ in NAV_SECTIONS
            if (key == "saved" and not user.get("guest"))
            or key in present_sections
            or any(isinstance(entry, str) and entry.startswith(key + "::") for entry in allowed)
        ]
    section_counts = {}
    for item in visible_items:
        if not item.get("isIndex"):
            sec = item["section"]
            section_counts[sec] = section_counts.get(sec, 0) + 1
    return {
        "version": version,
        "vis_key": vis_key,
        "personal_hash": p_hash,
        "visibleSections": visible_sections,
        "sectionCounts": section_counts,
    }

def safe_json_for_html(payload):
    return (
        json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        .replace("&", "\\u0026")
        .replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )

def esc_html(value):
    return (
        str(value if value is not None else "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )

def render_nav_html(visible_sections, active_section=None):
    allowed = set(visible_sections)
    parts = []
    for key, label in NAV_SECTIONS:
        if key not in allowed:
            continue
        active = ' class="active" aria-current="page"' if key == active_section else ""
        parts.append(f'<a href="/{key}"{active}>{esc_html(label)}</a>')
    return "".join(parts)

def home_name_lines(name, fallback):
    clean = str(name or fallback or "Jafekin").strip().replace("‘", "’")
    words = [part for part in re.split(r"\s+", clean) if part]
    return words or ["Jafekin"]

def home_seal_monogram(name):
    clean = str(name or "").strip()
    words = [part for part in re.split(r"\s+", clean) if part]
    if len(words) >= 2 and re.match(r"^[A-Za-z0-9]", words[0]) and re.match(r"^[A-Za-z0-9]", words[-1]):
        return (words[0][0] + words[-1][0]).upper()
    ascii_chars = re.sub(r"[^A-Za-z0-9]", "", clean)
    if ascii_chars:
        return ascii_chars[:2].upper()
    return clean[:2] or "KB"

def home_copyright_owner(profile, clean_site):
    eyebrow = str(profile.get("eyebrow") or "").strip()
    match = re.match(r"^@([A-Za-z0-9_.-]+)", eyebrow)
    if match:
        return match.group(1).upper()
    return str(profile.get("name") or clean_site or "MYKB").strip().upper()

def render_home_html(profile, site_name, section_counts, is_admin=False, *, ssr=True, intro=True, now_ms=None):
    clean_site = str(site_name or "MyKB").replace("‘", "’")
    counts = section_counts or {}
    total_entries = sum(int(v or 0) for v in counts.values())
    active_sections = sum(1 for k, v in counts.items() if k != "saved" and int(v or 0) > 0)
    ms = int(now_ms) if now_ms is not None else int(time.time() * 1000)
    dt = datetime.fromtimestamp(ms / 1000.0, BJ_TZ)
    hh = f"{dt.hour:02d}"
    mm = f"{dt.minute:02d}"
    ss = f"{dt.second:02d}"
    iso = dt.strftime("%Y-%m-%dT%H:%M:%S+08:00")

    lines = home_name_lines(profile.get("name"), clean_site)
    name_parts = []
    for idx, line in enumerate(lines):
        if idx == len(lines) - 1:
            trimmed = line[:-1] if len(line) > 1 and line.endswith(".") else line
            name_parts.append(
                f'<span class="home-name-line">{esc_html(trimmed)}<span class="home-name-dot" aria-hidden="true"></span></span>'
            )
        else:
            name_parts.append(f'<span class="home-name-line">{esc_html(line)}</span>')
    name_html = "".join(name_parts)

    eyebrow = profile.get("eyebrow") or "PRIVATE MARKDOWN ARCHIVE"
    tagline_html = (
        f'<p class="home-tagline">{esc_html(profile["tagline"])}</p>'
        if profile.get("tagline")
        else ""
    )
    motto_html = (
        f'<p class="home-motto"><span class="home-motto-rule" aria-hidden="true"></span><span>{esc_html(profile["motto"])}</span></p>'
        if profile.get("motto")
        else ""
    )

    projects = list(profile.get("projects") or [])
    pinned = projects[:4]
    also = projects[4:]
    seal = home_seal_monogram(profile.get("name") or clean_site)

    if pinned:
        count_label = f"{len(pinned):02d} / {len(projects):02d}" if len(projects) > len(pinned) else f"{len(pinned):02d}"
        work_rows = []
        for idx, item in enumerate(pinned, 1):
            url = item.get("url") or ""
            ext = ' target="_blank" rel="noopener noreferrer"' if re.match(r"^https?://", url, re.I) else ""
            desc_html = f'<span class="home-work-desc">{esc_html(item["desc"])}</span>' if item.get("desc") else ""
            tags_html = f'<span class="home-work-tags">{esc_html(item["tags"])}</span>' if item.get("tags") else ""
            work_rows.append(
                f'<li><a href="{esc_html(url)}"{ext}>'
                f'<span class="home-work-num">{idx:02d}</span>'
                f'<span class="home-work-main"><span class="home-work-title">{esc_html(item.get("name"))}</span>{desc_html}</span>'
                f'{tags_html}'
                f'<span class="home-work-arrow" aria-hidden="true">↗</span>'
                f'</a></li>'
            )
        card_body = (
            '<div class="home-card-head">'
            '<span class="home-card-label">PINNED</span>'
            f'<span class="home-card-count">{count_label}</span>'
            '</div>'
            f'<ol class="home-work">{"".join(work_rows)}</ol>'
        )
        if also:
            also_links = []
            for idx, item in enumerate(also):
                if idx > 0:
                    also_links.append('<span class="home-also-sep" aria-hidden="true">·</span>')
                url = item.get("url") or ""
                ext = ' target="_blank" rel="noopener noreferrer"' if re.match(r"^https?://", url, re.I) else ""
                also_links.append(f'<a href="{esc_html(url)}"{ext}>{esc_html(item.get("name"))}</a>')
            card_body += (
                '<div class="home-also">'
                '<span class="home-also-label">ALSO</span>'
                f'<div class="home-also-list">{"".join(also_links)}</div>'
                '</div>'
            )
    else:
        card_body = (
            '<div class="home-card-head">'
            '<span class="home-card-label">ARCHIVE</span>'
            f'<span class="home-card-count">{active_sections:02d}</span>'
            '</div>'
            '<dl class="home-spec">'
            f'<div><dt>SITE</dt><dd>{esc_html(clean_site)}</dd></div>'
            f'<div><dt>ENTRIES</dt><dd>{total_entries:,}</dd></div>'
            f'<div><dt>SECTIONS</dt><dd>{active_sections}</dd></div>'
            '</dl>'
        )

    links = list(profile.get("links") or [])
    connect_html = ""
    if links:
        link_parts = []
        for item in links:
            url = item.get("url") or ""
            ext = ' target="_blank" rel="noopener noreferrer"' if re.match(r"^https?://", url, re.I) else ""
            link_parts.append(
                f'<a class="home-connect-link" href="{esc_html(url)}"{ext}>'
                f'<span>{esc_html(item.get("label"))}</span>'
                f'<span class="home-work-arrow" aria-hidden="true">↗</span>'
                f'</a>'
            )
        connect_html = f'<div class="home-connect">{"".join(link_parts)}</div>'

    edit_btn = (
        '<button type="button" class="home-edit-trigger" id="edit-home-profile" aria-label="编辑主页简介">EDIT ✎</button>'
        if is_admin
        else ""
    )
    focus_html = "".join(
        f'<span>{esc_html(tag)}</span>'
        for tag in (profile.get("focusAreas") or [])
    )
    owner = home_copyright_owner(profile, clean_site)
    classes = "home-page is-intro" if intro else "home-page"
    ssr_attr = ' data-ssr="home"' if ssr else ""
    return (
        f'<main id="main" class="{classes}"{ssr_attr}>'
        '<div class="home-stage">'
        '<section class="home-id">'
        f'<p class="home-eyebrow">{esc_html(eyebrow)}</p>'
        f'<h1 class="home-name">{name_html}</h1>'
        f'{tagline_html}'
        f'{motto_html}'
        '</section>'
        '<section class="home-panel">'
        f'{edit_btn}'
        '<article class="home-card" aria-label="精选项目与联系方式">'
        f'<span class="home-seal" aria-hidden="true">{esc_html(seal)}</span>'
        f'{card_body}'
        f'{connect_html}'
        '</article>'
        '</section>'
        '<div class="home-wave-field" aria-hidden="true"></div>'
        f'<div class="home-band home-band--ink" aria-label="技术栈">{focus_html}</div>'
        '<div class="home-band home-band--paper">'
        f'<span class="home-band-copy">© {dt.year} {esc_html(owner)}</span>'
        f'<span class="home-band-entries">{total_entries:,} ENTRIES</span>'
        f'<time class="home-clock" datetime="{iso}"><span class="home-clock-tz">UTC+8</span><span class="home-clock-val">{hh}<span class="home-clock-sep">:</span>{mm}<span class="home-clock-sep">:</span>{ss}</span></time>'
        '</div>'
        '</div>'
        '</main>'
    )

def slug_for(item):
    name = Path(item["path"]).name
    return next((key for key in TESTS if name.startswith(key + "-")), "")

def limited():
    resource.setrlimit(resource.RLIMIT_CPU, (5, 5))
    resource.setrlimit(resource.RLIMIT_AS, (3 * 1024**3, 3 * 1024**3))
    resource.setrlimit(resource.RLIMIT_FSIZE, (256 * 1024, 256 * 1024))
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
    os.umask(0o077)

def runner_source(source, tests):
    return f'''import contextlib, io, json, sys, traceback
+class LimitedIO(io.StringIO):
+    def write(self, s):
+        if self.tell() + len(s) > {MAX_OUTPUT}:
+            raise RuntimeError("输出超过 {MAX_OUTPUT // 1024} KiB 限制")
+        return super().write(s)
+output = LimitedIO()
+def check(value, message="答案不正确"):
+    if not bool(value): raise AssertionError(message)
+def check_close(got, expected, atol=1e-6, rtol=1e-5):
+    import torch
+    if not torch.allclose(got, expected, atol=atol, rtol=rtol):
+        raise AssertionError(f"数值不匹配；得到 {{got}}，期望 {{expected}}")
+try:
+    with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
+        exec(compile({source!r}, "<submission>", "exec"), globals(), globals())
+        import torch
+        exec(compile({tests!r}, "<hidden-tests>", "exec"), globals(), globals())
+    result={{"status":"accepted","message":"全部隐藏测试通过","output":output.getvalue()}}
+except AssertionError as e:
+    result={{"status":"wrong_answer","message":str(e) or "隐藏测试未通过","output":output.getvalue()}}
+except BaseException as e:
+    result={{"status":"runtime_error","message":f"{{type(e).__name__}}: {{e}}","output":output.getvalue()}}
+print("__JUDGE_RESULT__"+json.dumps(result,ensure_ascii=False))
+'''.replace("\n+", "\n")

def source_path_for(item):
    section = item.get("section")
    if section not in SECTION_SOURCES:
        raise ValueError("此内容不可编辑")
    root, prefix = SECTION_SOURCES[section]
    path = item.get("path", "")
    if not path.startswith(prefix + "/"):
        raise ValueError("内容路径无效")
    target = (root / path.removeprefix(prefix + "/")).resolve()
    root = root.resolve()
    if target.suffix.lower() != ".md" or root not in target.parents:
        raise ValueError("内容路径无效")
    return target

def resolve_attachment_ref(item, raw_src):
    src = (raw_src or '').strip()
    if src.startswith('<') and '>' in src:
        src = src[1:src.index('>')].strip()
    else:
        src = re.split(r'\s+["\']', src, maxsplit=1)[0].strip()
    if not src or src.startswith('/') or urlsplit(src).scheme:
        return None
    base = '/' + '/'.join(quote(part, safe='') for part in item['path'].split('/'))
    if item['section'] == 'notes':
        if src.startswith('assets/'):
            relative = posixpath.normpath(unquote(urlsplit(src).path)).lstrip('/')
        else:
            relative = posixpath.normpath(unquote(urlsplit(urljoin(base, src)).path)).lstrip('/').removeprefix('notes/')
        return '/note-files/' + relative
    relative = posixpath.normpath(unquote(urlsplit(urljoin(base, src)).path)).lstrip('/')
    return '/content-files/' + relative

def save_article(article_id, body, revision):
    if not isinstance(body, str) or not body.strip():
        return 400, {"message": "Markdown 不能为空"}
    if len(body.encode("utf-8")) > 1024 * 1024:
        return 413, {"message": "Markdown 超过 1 MiB 限制"}
    with EDIT_LOCK:
        data = json.loads(INDEX.read_text(encoding="utf-8"))
        item = next((entry for entry in data["items"] if entry["id"] == article_id), None)
        if not item:
            return 404, {"message": "文章不存在"}
        try:
            target = source_path_for(item)
        except ValueError as error:
            return 400, {"message": str(error)}
        if not target.is_file():
            return 404, {"message": "源 Markdown 文件不存在"}
        temporary = None
        try:
            original = target.read_bytes()
            if revision != hashlib.sha256(original).hexdigest():
                return 409, {"message": "源文件已被其他窗口或本地编辑器修改，请重新打开文章后再保存"}
            backup = PROJECT / "content-backups" / article_id / (str(time.time_ns()) + ".md")
            backup.parent.mkdir(parents=True, exist_ok=True)
            backup.write_bytes(original)
            with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".jafekin-", delete=False) as handle:
                temporary = Path(handle.name)
            shutil.copymode(target, temporary)
            temporary.write_text(body, encoding="utf-8")
            os.replace(temporary, target)
            subprocess.run([sys.executable, str(PROJECT / "scripts" / "import_content.py")], cwd=PROJECT, check=True, timeout=60, capture_output=True, text=True)
            invalidate_index_cache()
            global PROBLEMS
            PROBLEMS = load_problems()
        except OSError as error:
            if temporary: temporary.unlink(missing_ok=True)
            return 500, {"message": "无法保存 Markdown：" + str(error)}
        except subprocess.TimeoutExpired:
            if temporary: temporary.unlink(missing_ok=True)
            return 503, {"message": "重建索引超时，请稍后刷新页面"}
        except subprocess.CalledProcessError as error:
            if temporary: temporary.unlink(missing_ok=True)
            return 500, {"message": "Markdown 已保存，但索引重建失败：" + (error.stderr[-160:] or "未知错误")}
        updated = json.loads(INDEX.read_text(encoding="utf-8"))
        return 200, {"ok": True, "id": updated["paths"].get(item["path"], article_id), "message": "已保存到源文件并更新索引"}

def rebuild_index():
    if not EDIT_LOCK.acquire(blocking=False):
        return 409, {"message": "正在保存文档或重建索引，请稍后重试"}
    try:
        if not (CONTENT_SOURCE.is_dir() and NOTES_SOURCE.is_dir()):
            return 503, {"message": "知识库源目录不可用，无法重建索引"}
        subprocess.run([sys.executable, str(PROJECT / "scripts" / "import_content.py"), "--force"], cwd=PROJECT, check=True, timeout=180, capture_output=True, text=True)
        invalidate_index_cache()
        global PROBLEMS
        PROBLEMS = load_problems()
        data = json.loads(INDEX.read_text(encoding="utf-8"))
        return 200, {"ok": True, "message": "索引已重建", "documents": len(data["items"]), "sections": data["sections"]}
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return 503, {"message": "索引重建失败，请检查源目录和服务日志后重试"}
    finally:
        EDIT_LOCK.release()

def delete_article(article_id, revision, copies):
    with EDIT_LOCK:
        data = json.loads(INDEX.read_text(encoding="utf-8"))
        item = next((entry for entry in data["items"] if entry["id"] == article_id), None)
        if not item:
            return 404, {"message": "文章不存在或已删除"}
        aliases = [path for path, identity in data["paths"].items() if identity == article_id]
        if copies != len(aliases):
            return 409, {"message": "文档副本数量已变化，请重新确认删除"}
        trash = PROJECT / "content-trash" / (str(time.time_ns()) + "-" + article_id)
        records = []
        moved = []
        try:
            for path in aliases:
                section = next((key for key, (_, prefix) in SECTION_SOURCES.items() if path.startswith(prefix + "/")), None)
                target = source_path_for({"section": section, "path": path})
                if not target.is_file() or hashlib.sha256(target.read_bytes()).hexdigest() != revision:
                    return 409, {"message": "源文档或重复副本已发生变化，请刷新后再删除"}
                records.append({"source": str(target), "trash": str(trash / "files" / path)})
            trash.mkdir(parents=True)
            (trash / "manifest.json").write_text(json.dumps({"title": item["title"], "id": article_id, "files": records}, ensure_ascii=False, indent=2), encoding="utf-8")
            for record in records:
                destination = Path(record["trash"])
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(record["source"], destination)
                moved.append(record)
            subprocess.run([sys.executable, str(PROJECT / "scripts" / "import_content.py")], cwd=PROJECT, check=True, timeout=60, capture_output=True, text=True)
            invalidate_index_cache()
            global PROBLEMS
            PROBLEMS = load_problems()
        except (OSError, ValueError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            for record in reversed(moved):
                shutil.move(record["trash"], record["source"])
            if moved:
                subprocess.run([sys.executable, str(PROJECT / "scripts" / "import_content.py")], cwd=PROJECT, timeout=60, capture_output=True)
            return 500, {"message": "删除失败，已恢复源文档：" + str(error)}
        return 200, {"ok": True, "message": "文档已移入回收目录", "files": len(records), "trash": str(trash)}

def create_article(payload):
    section = payload.get("section")
    title = payload.get("title")
    category = payload.get("category", "")
    body = payload.get("body")
    if not isinstance(section, str) or section not in SECTION_SOURCES:
        return 400, {"message": "请选择有效栏目"}
    if not isinstance(title, str) or not title.strip() or len(title) > 120:
        return 400, {"message": "请填写标题，最多 120 个字符"}
    title = title.strip()
    if not isinstance(category, str) or len(category) > 80:
        return 400, {"message": "分类最多 80 个字符"}
    category = category.strip()
    if section == "learning":
        category = ""
    for name in [title, category]:
        if name and (name.startswith('.') or name.endswith('.') or re.search(r'[\\/:*?"<>|\x00-\x1f\x7f]', name)):
            return 400, {"message": "标题和分类不能包含路径符号、控制字符或以点开头/结尾"}
    if title in ["目录", "README", "00-导航", "99-完整索引"]:
        return 400, {"message": "此标题用于知识库目录，请换一个文档标题"}
    if not isinstance(body, str) or not body.strip():
        return 400, {"message": "请填写文档正文"}
    content = "# " + title + "\n\n" + body.strip() + "\n"
    if len(content.encode("utf-8")) > 1024 * 1024:
        return 413, {"message": "文档超过 1 MiB 限制"}
    with EDIT_LOCK:
        root, prefix = SECTION_SOURCES[section]
        relative = Path(category) / (title + ".md") if category else Path(title + ".md")
        try:
            target = source_path_for({"section": section, "path": prefix + "/" + relative.as_posix()})
            if section == "notes":
                if not root.is_dir():
                    return 503, {"message": "知识库源目录不可用"}
            else:
                if not CONTENT_SOURCE.is_dir():
                    return 503, {"message": "知识库源目录不可用"}
                root.mkdir(parents=True, exist_ok=True)
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("x", encoding="utf-8") as handle:
                handle.write(content)
            subprocess.run([sys.executable, str(PROJECT / "scripts" / "import_content.py")], cwd=PROJECT, check=True, timeout=60, capture_output=True, text=True)
            invalidate_index_cache()
            global PROBLEMS
            PROBLEMS = load_problems()
            updated = json.loads(INDEX.read_text(encoding="utf-8"))
            article_id = updated["paths"][prefix + "/" + relative.as_posix()]
        except FileExistsError:
            return 409, {"message": "此分类下已有同名文档，请更换标题"}
        except (ValueError, OSError) as error:
            return 400, {"message": "创建失败：" + str(error)}
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            return 503, {"message": "源文件已创建，但索引更新失败，请稍后重建索引"}
        return 201, {"ok": True, "id": article_id, "message": "文档已创建并保存到源目录"}

def run_judge(problem_id, source):
    item = cached_problems().get(problem_id)
    if not item:
        return 404, {"status":"invalid_problem","message":"题目不存在"}
    slug = slug_for(item)
    if slug not in TESTS:
        return 400, {"status":"not_supported","message":"这道题尚未配置自动评测"}
    if not isinstance(source, str) or not source.strip():
        return 400, {"status":"invalid_source","message":"代码不能为空"}
    if len(source.encode()) > MAX_SOURCE:
        return 413, {"status":"invalid_source","message":"代码超过 64 KiB 限制"}
    if not (VENV / 'bin' / 'python3').is_file() or not shutil.which('bwrap') or not shutil.which('systemd-run'):
        return 503, {'status':'unavailable','message':'评测环境未配置；请安装隔离运行依赖后启用'}
    if not CONCURRENCY.acquire(blocking=False):
        return 429, {"status":"busy","message":"评测队列繁忙，请稍后重试"}
    started = time.monotonic()
    try:
        with tempfile.TemporaryDirectory(prefix="mykb-judge-") as tmp:
            runner = Path(tmp) / "runner.py"
            runner.write_text(runner_source(source, TESTS[slug]))
            command = [
                "systemd-run", "--user", "--scope", "--quiet", "-p", "TasksMax=64", "-p", "MemoryMax=2G",
                "bwrap", "--die-with-parent", "--new-session", "--unshare-pid", "--unshare-ipc", "--unshare-net", "--unshare-uts",
                "--ro-bind", "/usr", "/usr", "--ro-bind", "/sys", "/sys", "--symlink", "usr/bin", "/bin",
                "--symlink", "usr/lib", "/lib", "--proc", "/proc", "--dev", "/dev",
                "--ro-bind", str(VENV), "/runtime", "--dir", "/work",
                "--ro-bind", str(runner), "/work/runner.py", "--chdir", "/work",
                "--tmpfs", "/tmp", "--setenv", "HOME", "/tmp",
                "--setenv", "PYTHONPATH", "", "--setenv", "TORCH_HOME", "/tmp",
                "/runtime/bin/python3", "-I", "/work/runner.py",
            ]
            with tempfile.TemporaryFile() as output:
                try:
                    proc = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=output,
                                          stderr=subprocess.STDOUT, timeout=TIMEOUT,
                                          preexec_fn=limited, check=False)
                except subprocess.TimeoutExpired:
                    return 200, {"status":"time_limit","message":f"执行超过 {TIMEOUT} 秒","durationMs":round((time.monotonic()-started)*1000)}
                output.seek(0)
                text = output.read(MAX_OUTPUT).decode("utf-8", "replace")
            marker = "__JUDGE_RESULT__"
            lines = [line[len(marker):] for line in text.splitlines() if line.startswith(marker)]
            if not lines:
                duration = round((time.monotonic()-started)*1000)
                if proc.returncode in (-9, 137) and duration >= 4500:
                    return 200, {"status":"time_limit","message":"执行超过 CPU 时间限制","durationMs":duration}
                message = text[-2000:].strip() or f"评测进程异常退出（code {proc.returncode}）"
                return 200, {"status":"runtime_error","message":message,"durationMs":duration}
            result = json.loads(lines[-1])
            result["durationMs"] = round((time.monotonic()-started)*1000)
            result["output"] = result.get("output","")[-MAX_OUTPUT:]
            return 200, result
    finally:
        CONCURRENCY.release()

class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".ico": "image/x-icon",
        ".webmanifest": "application/manifest+json",
    }

    def __init__(self,*args,**kwargs):
        self._cache_control = None
        super().__init__(*args,directory=str(ROOT),**kwargs)

    def client_allowed(self):
        now=time.monotonic(); ip=self.client_address[0]
        with RATE_LOCK:
            queue=RATE[ip+ ("login" if self.request_path()=="/api/auth/login" else "actions")]
            while queue and queue[0] < now-60: queue.popleft()
            if len(queue) >= (12 if self.request_path()=="/api/auth/login" else 60): return False
            queue.append(now); return True

    def send_bytes_response(self, status, body, content_type, *, cache_control=None, etag=None, vary="Accept-Encoding", compressed=False, extra_headers=None):
        self._cache_control = cache_control
        self.send_response(status)
        if compressed:
            self.send_header("Content-Encoding", "gzip")
        if vary:
            self.send_header("Vary", vary)
        if etag:
            self.send_header("ETag", etag)
        if extra_headers:
            for key, value in extra_headers:
                self.send_header(key, value)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_not_modified(self, etag, *, cache_control=None, vary="Accept-Encoding"):
        self._cache_control = cache_control
        self.send_response(304)
        self.send_header("ETag", etag)
        if vary:
            self.send_header("Vary", vary)
        self.end_headers()

    def json_response(self, status, payload, *, cache_control=None, etag=None, extra_headers=None):
        body=json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode()
        compressed = len(body) >= 512 and accepts_gzip(self.headers.get('Accept-Encoding'))
        if compressed: body = gzip.compress(body, compresslevel=4)
        self.send_bytes_response(
            status,
            body,
            "application/json; charset=utf-8",
            cache_control=cache_control,
            etag=etag,
            compressed=compressed,
            extra_headers=extra_headers,
        )

    def request_path(self):
        return '/' + posixpath.normpath(unquote(urlsplit(self.path).path)).lstrip('/')

    def require_user(self):
        user=accounts.session_user(self.headers.get('Cookie'))
        if not user: self.json_response(401, {"message":"请先登录"})
        return user

    def session_or_guest(self):
        return accounts.session_user(self.headers.get('Cookie')) or accounts.guest_user()

    def require_reader(self):
        user = self.session_or_guest()
        if not user:
            self.json_response(401, {"message": "请先登录"})
        return user

    def if_none_match_hit(self, etag):
        raw = self.headers.get("If-None-Match", "")
        if not raw:
            return False
        return etag in [tag.strip() for tag in raw.split(",")]

    def content_index(self, user, summary=False, section=None, featured=False):
        bundle = cached_index_bundle()
        raw = bundle["raw"]
        personal = personal_documents.list_items(user)
        p_hash = user_personal_hash(personal)
        source_items = bundle["summary_items"] if summary else raw["items"]
        if user["admin"] or user["permissions"].get("visible") is None:
            items = list(source_items)
        else:
            items = [item for item in source_items if accounts.visible(user, item)]
        if summary:
            personal_entries = [{k: v for k, v in item.items() if k != "search"} for item in personal]
        else:
            personal_entries = list(personal)
        all_items = items + personal_entries
        sections_meta = [
            {**sec, "count": sum(item["section"] == sec["id"] and not item.get("isIndex") for item in all_items)}
            for sec in raw.get("sections", [])
        ]
        if summary and section:
            if section == "saved":
                saved_map = accounts.read_state(user).get("saved") or {}
                filtered_items = [item for item in all_items if item.get("personal") or saved_map.get(item["id"])]
            elif section == "papers" and featured:
                filtered_items = [item for item in all_items if item["section"] == "papers" and not item.get("isIndex") and is_recent_paper_item(item)]
            else:
                filtered_items = [item for item in all_items if item["section"] == section]
            ids = {item["id"] for item in filtered_items}
            paths = {key: value for key, value in bundle["alias_paths"].items() if value in ids}
            return {
                "generatedAt": raw["generatedAt"] + ":" + p_hash,
                "sources": raw.get("sources", []) if user["admin"] else [],
                "items": filtered_items,
                "paths": paths,
                "sections": sections_meta,
                "partial": True,
                "section": section,
                "featured": bool(featured) if section == "papers" else False,
            }
        ids = {item["id"] for item in all_items}
        paths_map = bundle["alias_paths"] if summary else raw.get("paths", {})
        paths = {key: value for key, value in paths_map.items() if value in ids}
        return {
            "generatedAt": raw["generatedAt"] + ":" + p_hash,
            "sources": raw.get("sources", []) if user["admin"] else [],
            "items": all_items,
            "paths": paths,
            "sections": sections_meta,
        }

    def serve_summary_index(self, user, section=None, featured=False):
        bundle = cached_index_bundle()
        personal = personal_documents.list_items(user)
        meta = user_index_meta(user, bundle, personal)
        want_gzip = accepts_gzip(self.headers.get("Accept-Encoding"))
        if section == "saved":
            saved_map = accounts.read_state(user).get("saved") or {}
            saved_hash = hashlib.sha256(json.dumps(sorted(saved_map.keys()), separators=(",", ":")).encode()).hexdigest()[:12]
            cache_key = (meta["vis_key"], int(user["admin"]), meta["personal_hash"], "saved", saved_hash)
        elif section == "papers" and featured:
            today_str = datetime.now(BJ_TZ).date().isoformat()
            cache_key = (meta["vis_key"], int(user["admin"]), meta["personal_hash"], "papers", f"featured:{today_str}")
        else:
            cache_key = (meta["vis_key"], int(user["admin"]), meta["personal_hash"], section or "ALL", "")
        with bundle["summary_cache_lock"]:
            cached = bundle["summary_cache"].get(cache_key)
            if cached is not None:
                bundle["summary_cache"].move_to_end(cache_key)
        if cached is None:
            payload = self.content_index(user, summary=True, section=section, featured=featured)
            payload["version"] = meta["version"]
            raw_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
            etag_tag = hashlib.sha256(f"{meta['version']}:{cache_key}".encode()).hexdigest()[:20]
            cached = (etag_tag, raw_bytes, gz_bytes)
            with bundle["summary_cache_lock"]:
                bundle["summary_cache"][cache_key] = cached
                bundle["summary_cache"].move_to_end(cache_key)
                while len(bundle["summary_cache"]) > SUMMARY_CACHE_MAX:
                    bundle["summary_cache"].popitem(last=False)
        etag_tag, raw_bytes, gz_bytes = cached
        etag = f'"{etag_tag}-{"gz" if want_gzip else "raw"}"'
        if self.if_none_match_hit(etag):
            self.send_not_modified(etag, cache_control="private, no-cache")
            return
        body = gz_bytes if want_gzip else raw_bytes
        self.send_bytes_response(
            200,
            body,
            "application/json; charset=utf-8",
            cache_control="private, no-cache",
            etag=etag,
            compressed=want_gzip,
        )

    def serve_article_json(self, user, article_id, include_meta=False):
        item = self.allowed_article(user, article_id)
        if not item:
            self.json_response(403, {"message": "没有访问此文档的权限"})
            return
        article_path = ROOT / "data" / "articles" / f"{article_id}.json"
        if not article_path.is_file():
            self.json_response(404, {"message": "文章不存在"})
            return
        stat = article_path.stat()
        want_gzip = accepts_gzip(self.headers.get("Accept-Encoding"))
        bundle = cached_index_bundle()
        meta_flag = "m" if include_meta else "b"
        etag = f'"{stat.st_mtime_ns}-{stat.st_size}-{bundle["revision"]}-{meta_flag}-{"gz" if want_gzip else "raw"}"'
        if self.if_none_match_hit(etag):
            self.send_not_modified(etag, cache_control="private, no-cache")
            return
        raw_bytes = article_path.read_bytes()
        if include_meta:
            data = json.loads(raw_bytes)
            summary_item = bundle["summary_by_id"].get(article_id)
            if summary_item:
                data["item"] = summary_item
            raw_bytes = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        compressed = want_gzip and len(raw_bytes) >= 512
        body = gzip.compress(raw_bytes, compresslevel=5) if compressed else raw_bytes
        self.send_bytes_response(
            200,
            body,
            "application/json; charset=utf-8",
            cache_control="private, no-cache",
            etag=etag,
            compressed=compressed,
        )

    def serve_articles_bundle(self, user, section):
        if section != "learning":
            self.json_response(400, {"message": "不支持的批量栏目"})
            return
        bundle = cached_index_bundle()
        personal = personal_documents.list_items(user)
        meta = user_index_meta(user, bundle, personal)
        want_gzip = accepts_gzip(self.headers.get("Accept-Encoding"))
        state = accounts.read_state(user)
        allowed = user["permissions"].get("visible")
        if user["admin"] or allowed is None:
            visible_learning = ordered_learning_items(
                bundle["summary_items"], state.get("learningOrder")
            )
        else:
            visible_learning = ordered_learning_items(
                (item for item in bundle["summary_items"] if accounts.visible(user, item)),
                state.get("learningOrder"),
            )
        selected_ids = []
        total_bytes = 0
        complete = True
        for item in visible_learning:
            if len(selected_ids) >= MAX_LEARNING_BUNDLE_ARTICLES:
                complete = False
                break
            article_path = ROOT / "data" / "articles" / f"{item['id']}.json"
            if not article_path.is_file():
                continue
            size = article_path.stat().st_size
            if selected_ids and total_bytes + size > MAX_LEARNING_BUNDLE_BYTES:
                complete = False
                break
            if size > MAX_LEARNING_BUNDLE_BYTES:
                complete = False
                continue
            selected_ids.append(item["id"])
            total_bytes += size
        ids_sig = hashlib.sha256(",".join(sorted(selected_ids)).encode()).hexdigest()[:16]
        cache_key = (meta["vis_key"], int(user["admin"]), meta["personal_hash"], section, ids_sig, complete)
        with bundle["article_bundle_cache_lock"]:
            cached = bundle["article_bundle_cache"].get(cache_key)
            if cached is not None:
                bundle["article_bundle_cache"].move_to_end(cache_key)
        if cached is None:
            articles = {}
            for article_id in selected_ids:
                article_path = ROOT / "data" / "articles" / f"{article_id}.json"
                if article_path.is_file():
                    articles[article_id] = json.loads(article_path.read_text(encoding="utf-8"))
            payload = {
                "version": meta["version"],
                "section": section,
                "complete": complete,
                "articles": articles,
            }
            raw_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
            etag_tag = hashlib.sha256(f"{meta['version']}:{cache_key}".encode()).hexdigest()[:20]
            cached = (etag_tag, raw_bytes, gz_bytes)
            with bundle["article_bundle_cache_lock"]:
                bundle["article_bundle_cache"][cache_key] = cached
                bundle["article_bundle_cache"].move_to_end(cache_key)
                while len(bundle["article_bundle_cache"]) > ARTICLE_BUNDLE_CACHE_MAX:
                    bundle["article_bundle_cache"].popitem(last=False)
        etag_tag, raw_bytes, gz_bytes = cached
        etag = f'"{etag_tag}-{"gz" if want_gzip else "raw"}"'
        if self.if_none_match_hit(etag):
            self.send_not_modified(etag, cache_control="private, no-cache")
            return
        body = gz_bytes if want_gzip else raw_bytes
        self.send_bytes_response(
            200,
            body,
            "application/json; charset=utf-8",
            cache_control="private, no-cache",
            etag=etag,
            compressed=want_gzip,
        )

    def load_bootstrap_article(self, user, bundle, article_id):
        if not article_id:
            return None
        if article_id.startswith("personal-"):
            status, data = personal_documents.read(user, article_id)
            if status != 200:
                return None
            if len(data.get("body", "").encode("utf-8")) > MAX_BOOTSTRAP_ARTICLE_BYTES:
                return None
            summary_item = {k: v for k, v in data.items() if k not in ("search", "body", "revision", "copies")}
            return {"id": article_id, "item": summary_item, "data": data}
        item = self.allowed_article(user, article_id)
        if not item:
            return None
        article_path = ROOT / "data" / "articles" / f"{article_id}.json"
        if not article_path.is_file():
            return None
        try:
            if article_path.stat().st_size > MAX_BOOTSTRAP_ARTICLE_BYTES:
                return None
            data = json.loads(article_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
        summary_item = bundle["summary_by_id"].get(article_id)
        return {"id": article_id, "item": summary_item, "data": data}

    def serve_spa_html(self, path, query=None):
        query = query or {}
        requested_id = query.get("id", [None])[0]
        template, article_preloads = cached_html_bundle()
        session_user = accounts.session_user(self.headers.get("Cookie"))
        guest = None if session_user else accounts.guest_user()
        guest_enabled = (
            (guest is not None)
            if session_user is None
            else (accounts.guest_user() is not None)
        )
        if path == "/login" and session_user is not None:
            self.send_bytes_response(
                302,
                b"",
                "text/plain; charset=utf-8",
                cache_control="private, no-store",
                vary="Cookie",
                extra_headers=[("Location", "/")],
            )
            return
        effective_user = session_user if path == "/saved" else (None if path == "/login" else (session_user or guest))
        if effective_user is None:
            bootstrap = {
                "siteName": SITE_NAME,
                "siteLogo": SITE_LOGO,
                "user": None,
                "authenticated": False,
                "guestEnabled": guest_enabled,
                "loginPage": path in ("/login", "/saved"),
            }
            html = template.replace("<body>", '<body class="signed-out">', 1)
            html = html.replace(
                '<div id="app"><div class="loading">正在载入学习库…</div></div>',
                '<div id="app"></div>',
                1,
            )
        else:
            is_guest = bool(effective_user.get("guest"))
            state = {} if is_guest else accounts.read_state(effective_user)
            profile = accounts.read_profile(SITE_NAME)
            bundle = cached_index_bundle()
            personal = [] if is_guest else personal_documents.list_items(effective_user)
            meta = user_index_meta(effective_user, bundle, personal)
            bootstrap = {
                "siteName": SITE_NAME,
                "siteLogo": SITE_LOGO,
                "user": effective_user,
                "authenticated": not is_guest,
                "guestEnabled": guest_enabled,
                "state": state,
                "profile": profile,
                "visibleSections": meta["visibleSections"],
                "sectionCounts": meta["sectionCounts"],
                "indexVersion": meta["version"],
            }
            html = template
            if state.get("accentTheme") == "yellow":
                html = html.replace("<body>", '<body class="yellow-theme">', 1)
                html = html.replace('src="/logo.svg?v=hand-4"', 'src="/assets/logo-warm.svg?v=hand-4"', 1)
            is_home = path in ("/", "/index.html")
            is_learning = path == "/learning"
            active_section = None if is_home else path.lstrip("/")
            nav_html = render_nav_html(meta["visibleSections"], active_section)
            html = html.replace(
                '<nav id="nav" aria-label="主导航"></nav>',
                f'<nav id="nav" aria-label="主导航">{nav_html}</nav>',
                1,
            )
            if (is_learning or requested_id) and article_preloads:
                html = html.replace("</head>", f"    {article_preloads}\n  </head>", 1)
            if is_learning:
                allowed = effective_user["permissions"].get("visible")
                learning_items = [
                    item
                    for item in bundle["summary_items"]
                    if item["section"] == "learning"
                    and (effective_user["admin"] or allowed is None or accounts.visible(effective_user, item))
                ]
                learning_ids = {item["id"] for item in learning_items}
                learning_paths = {
                    key: value
                    for key, value in bundle["alias_paths"].items()
                    if value in learning_ids
                }
                bootstrap["learningItems"] = learning_items
                bootstrap["learningPaths"] = learning_paths
                ordered = ordered_learning_items(
                    learning_items, state.get("learningOrder")
                )
                prioritized = []
                if requested_id:
                    req_item = next(
                        (item for item in ordered if item["id"] == requested_id),
                        None,
                    )
                    if req_item:
                        prioritized.append(req_item)
                prioritized.extend(
                    item for item in ordered if item["id"] != requested_id
                )
                learning_articles = {}
                total_learning_bytes = 0
                learning_complete = True
                for entry in prioritized:
                    if len(learning_articles) >= MAX_LEARNING_BUNDLE_ARTICLES:
                        learning_complete = False
                        break
                    article_path = ROOT / "data" / "articles" / f"{entry['id']}.json"
                    if not article_path.is_file():
                        continue
                    try:
                        size = article_path.stat().st_size
                        if (
                            learning_articles
                            and total_learning_bytes + size > MAX_BOOTSTRAP_LEARNING_BYTES
                        ):
                            learning_complete = False
                            break
                        if size > MAX_BOOTSTRAP_LEARNING_BYTES:
                            learning_complete = False
                            continue
                        learning_articles[entry["id"]] = json.loads(
                            article_path.read_text(encoding="utf-8")
                        )
                        total_learning_bytes += size
                    except (OSError, json.JSONDecodeError):
                        learning_complete = False
                if learning_articles:
                    bootstrap["learningArticles"] = learning_articles
                    bootstrap["learningArticlesComplete"] = learning_complete
                if requested_id and requested_id not in learning_articles:
                    initial_article = self.load_bootstrap_article(
                        effective_user, bundle, requested_id
                    )
                    if initial_article:
                        bootstrap["initialArticle"] = initial_article
            elif requested_id:
                initial_article = self.load_bootstrap_article(effective_user, bundle, requested_id)
                if initial_article:
                    bootstrap["initialArticle"] = initial_article
            if is_home:
                html = html.replace(
                    '<a class="brand-home" href="/">',
                    '<a class="brand-home" href="/" aria-current="page">',
                    1,
                )
                home_markup = render_home_html(
                    profile,
                    SITE_NAME,
                    meta["sectionCounts"],
                    is_admin=bool(effective_user["admin"]),
                )
                html = html.replace(
                    '<div id="app"><div class="loading">正在载入学习库…</div></div>',
                    f'<div id="app">{home_markup}</div>',
                    1,
                )
        bootstrap_tag = f'<script type="application/json" id="mykb-bootstrap">{safe_json_for_html(bootstrap)}</script>'
        html = html.replace("</body>", bootstrap_tag + "</body>", 1)
        raw_bytes = html.encode("utf-8")
        want_gzip = accepts_gzip(self.headers.get("Accept-Encoding"))
        body = gzip.compress(raw_bytes, compresslevel=5) if want_gzip else raw_bytes
        self.send_bytes_response(
            200,
            body,
            "text/html; charset=utf-8",
            cache_control="private, no-store",
            vary="Cookie, Accept-Encoding",
            compressed=want_gzip,
        )

    def allowed_article(self,user,article_id):
        bundle = cached_index_bundle()
        item = bundle["items_by_id"].get(article_id)
        if not item:
            return None
        return item if accounts.visible(user, item) else None

    def do_POST(self):
        self._cache_control = None
        path = self.request_path()
        if path.startswith("/api/"):
            origin = self.headers.get("Origin")
            if self.headers.get("Sec-Fetch-Site") == "cross-site" or (origin and urlsplit(origin).netloc != self.headers.get("Host")):
                self.close_connection = True
                self.json_response(403, {"message": "不允许跨站保存"}); return
            if self.headers.get_content_type() != "application/json":
                self.close_connection = True
                self.json_response(415, {"message": "请使用 JSON 提交"}); return
        if path not in ("/api/state", "/api/auth/logout") and not self.client_allowed():
            self.close_connection = True
            self.json_response(429, {"status": "rate_limit", "message": "提交过于频繁，请稍后重试"}); return
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0 or length > 1024 * 1024 + 4096:
            self.close_connection = True
            self.json_response(413, {"status": "invalid_request", "message": "请求过大"}); return
        try:
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict): raise ValueError("invalid payload")
        except Exception:
            self.json_response(400, {"status": "invalid_request", "message": "JSON 格式错误"}); return
        if path == '/api/auth/login':
            result=accounts.login(payload.get('username'),payload.get('password'))
            if not result:
                self.json_response(401,{'message':'账号或密码错误'}); return
            token,user=result
            state = accounts.read_state(user)
            profile = accounts.read_profile(SITE_NAME)
            bundle = cached_index_bundle()
            personal = personal_documents.list_items(user)
            meta = user_index_meta(user, bundle, personal)
            self.json_response(
                200,
                {
                    'user': user,
                    'authenticated': True,
                    'guestEnabled': accounts.guest_user() is not None,
                    'state': state,
                    'profile': profile,
                    'visibleSections': meta['visibleSections'],
                    'sectionCounts': meta['sectionCounts'],
                    'indexVersion': meta['version'],
                },
                cache_control='no-store',
                extra_headers=[('Set-Cookie', f'mykb_session={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800')],
            )
            return
        user=self.require_user()
        if not user:return
        if path == '/api/auth/logout':
            accounts.logout(self.headers.get('Cookie'))
            self.send_bytes_response(
                200,
                b'{}',
                'application/json; charset=utf-8',
                cache_control='no-store',
                vary=None,
                extra_headers=[('Set-Cookie', 'mykb_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')],
            )
            return
        if path == '/api/auth/password':
            try:
                with accounts.connect() as conn:
                    row=conn.execute('SELECT password FROM users WHERE id=?',(user['id'],)).fetchone()
                    if not accounts.verify(payload.get('currentPassword',''),row['password']): raise ValueError('当前密码错误')
                    hashed=accounts.password_hash(payload.get('password'))
                    conn.execute('UPDATE users SET password=? WHERE id=?',(hashed,user['id']))
                    conn.execute('DELETE FROM sessions WHERE user_id=?',(user['id'],))
                self.json_response(200,{'message':'密码已修改，请重新登录'})
            except ValueError as error:self.json_response(400,{'message':str(error)})
            return
        if path == '/api/state':
            try:
                accounts.write_state(user,payload.get('key'),payload.get('value'))
                self.json_response(200,{'ok':True})
            except ValueError as error:self.json_response(400,{'message':str(error)})
            return
        if path == '/api/profile':
            if not user['admin']:
                self.json_response(403, {'message': '仅管理员可编辑主页简介'}); return
            try:
                profile = accounts.write_profile(payload, SITE_NAME)
                self.json_response(200, {'ok': True, 'profile': profile, 'message': '个人简介已保存'})
            except ValueError as error:
                self.json_response(400, {'message': str(error)})
            return
        if path == '/api/admin/users':
            if not user['admin']:self.json_response(403,{'message':'仅管理员可管理用户'});return
            try:self.json_response(200,accounts.manage(payload,user))
            except ValueError as error:self.json_response(400,{'message':str(error)})
            return
        if path == '/api/index/rebuild' and not user['admin']:
            self.json_response(403,{'message':'仅管理员可重建索引'});return
        if path == '/api/articles' and payload.get('section') == 'saved':
            try:
                status, result = personal_documents.create(user, payload)
                self.json_response(status, result)
            except ValueError as error:
                self.json_response(400, {'message': str(error)})
            return
        if path.startswith('/api/articles/personal-'):
            identity = path.removeprefix('/api/articles/').removesuffix('/delete')
            try:
                status, result = personal_documents.change(user, identity, payload, delete=path.endswith('/delete'))
                self.json_response(status, result)
            except ValueError as error:
                self.json_response(400, {'message': str(error)})
            return
        if path == '/api/articles':
            if payload.get('section') == 'learning':
                payload['category'] = ''
            if not accounts.may(user,'create') or not accounts.visible(user,{'section':payload.get('section',''),'category':payload.get('category') or '综合'}):
                self.json_response(403,{'message':'没有此分类的新建权限'});return
        if path.startswith('/api/articles/') or path == '/api/judge':
            article_id=payload.get('problemId') if path=='/api/judge' else path.removeprefix('/api/articles/').removesuffix('/delete')
            if not self.allowed_article(user,article_id):self.json_response(403,{'message':'没有访问此文档的权限'});return
            action='delete' if path.endswith('/delete') else 'edit'
            if path!='/api/judge' and not accounts.may(user,action):self.json_response(403,{'message':'没有此文档的修改权限'});return
        if path == "/api/links/preview":
            try:
                self.json_response(200, fetch_link_metadata(payload.get("url")))
            except Exception as error:
                message = str(error) if isinstance(error, ValueError) else "读取网站失败，可手动填写后收藏"
                self.json_response(422, {"message": message})
            return
        if path == "/api/index/rebuild":
            status, result = rebuild_index()
            self.json_response(status, result); return
        if path == "/api/articles":
            status, result = create_article(payload)
            self.json_response(status, result); return
        if path == "/api/judge":
            status, result = run_judge(payload.get("problemId"), payload.get("source"))
            self.json_response(status, result); return
        if path.startswith("/api/articles/"):
            if path.endswith("/delete"):
                status, result = delete_article(path.removeprefix("/api/articles/").removesuffix("/delete"), payload.get("revision"), payload.get("copies"))
                self.json_response(status, result); return
            status, result = save_article(path.removeprefix("/api/articles/"), payload.get("body"), payload.get("revision"))
            self.json_response(status, result); return
        self.json_response(404, {"message": "Not found"})

    def do_GET(self):
        self._cache_control = None
        query = parse_qs(urlsplit(self.path).query)
        summary_index = query.get('view') == ['summary']
        section_param = query.get('section', [None])[0]
        featured_param = query.get('featured') == ['1']
        meta_param = query.get('meta') == ['1']
        has_version_query = bool(query.get('v'))
        path=self.request_path()
        self.path=quote(path, safe='/')
        public=path in ('/api/config','/','/login','/index.html','/style.css','/favicon.ico','/favicon.svg','/favicon-16x16.png','/favicon-32x32.png','/apple-touch-icon.png','/icon-192.png','/icon-512.png','/site.webmanifest','/logo.svg','/logo-mark.svg','/jkb-logo-v2.png','/interview','/problems','/learning','/papers','/news','/notes','/saved') or path.startswith('/assets/')
        reader_get = (
            path in ('/api/auth/me', '/api/profile', '/data/articles-bundle')
            or (path == '/data/index.json' and not (summary_index and section_param == 'saved'))
            or (path.startswith('/data/articles/') and not path.startswith('/data/articles/personal-'))
            or path.startswith('/note-files/')
            or path.startswith('/content-files/')
            or (path.startswith('/data/') and path != '/data/index.json' and not path.startswith('/data/articles/personal-'))
        )
        user=None
        if not public:
            user = self.require_reader() if reader_get else self.require_user()
            if not user:return
        if path=='/api/config':self.json_response(200,{'siteName':SITE_NAME,'siteLogo':SITE_LOGO});return
        if path=='/api/auth/me':
            self.json_response(
                200,
                {
                    'user': user,
                    'authenticated': not bool(user.get('guest')),
                    'guestEnabled': True if user.get('guest') else (accounts.guest_user() is not None),
                },
            )
            return
        if path=='/api/state':self.json_response(200,accounts.read_state(user));return
        if path=='/api/profile':self.json_response(200,{'profile':accounts.read_profile(SITE_NAME)});return
        if path=='/api/admin/users':
            if not user['admin']:self.json_response(403,{'message':'仅管理员可管理用户'});return
            bundle = cached_index_bundle()
            catalog=sorted({(item['section'],item['category']) for item in bundle['raw']['items']})
            self.json_response(200,{'users':accounts.users(),'categories':[{'section':section,'category':category,'key':section+'::'+category} for section,category in catalog]});return
        if path=='/data/index.json':
            if summary_index:
                valid_section = section_param if section_param in dict(NAV_SECTIONS) else None
                self.serve_summary_index(user, section=valid_section, featured=featured_param)
            else:
                self.json_response(200,self.content_index(user,summary=False), cache_control='private, no-store')
            return
        if path=='/data/articles-bundle':
            self.serve_articles_bundle(user, section_param)
            return
        if path.startswith('/data/articles/personal-') or path.startswith('/api/articles/personal-'):
            identity = path.removeprefix('/data/articles/').removeprefix('/api/articles/')
            if path.startswith('/data/articles/'):
                if not identity.endswith('.json'):
                    self.json_response(404, {'message': '文档不存在'}); return
                identity = identity.removesuffix('.json')
            status, result = personal_documents.read(user, identity)
            self.json_response(status, result); return
        if path.startswith('/data/articles/'):
            article_id=path.removeprefix('/data/articles/').removesuffix('.json')
            if not path.endswith('.json'):
                self.json_response(403,{'message':'没有访问此文档的权限'});return
            self.serve_article_json(user, article_id, include_meta=meta_param)
            return
        elif path.startswith('/data/'):
            self.json_response(403,{'message':'不允许访问此文件'});return
        if path.startswith('/note-files/') or path.startswith('/content-files/'):
            is_notes=path.startswith('/note-files/')
            base_dir=(ROOT / ('note-files' if is_notes else 'content-files')).resolve()
            target=(ROOT / path.lstrip('/')).resolve()
            if base_dir not in target.parents or not target.is_file():self.json_response(404,{'message':'附件不存在'});return
            if is_notes:
                section='notes'
                rel_content=''
            else:
                rel_content=path.removeprefix('/content-files/')
                section=next((key for key, (_, prefix) in SECTION_SOURCES.items() if key!='notes' and rel_content.startswith(prefix+'/')), None)
                if not section:self.json_response(404,{'message':'附件不存在'});return
            if not user['admin'] and user['permissions'].get('visible') is not None:
                bundle = cached_index_bundle()
                section_items=[item for item in bundle['summary_items'] if item['section']==section]
                if not section_items or any(not accounts.visible(user,item) for item in section_items):
                    visible_items=[item for item in section_items if accounts.visible(user,item)]
                    if not is_notes:
                        target_dir=posixpath.dirname(rel_content)
                        visible_items.sort(key=lambda item: not (target_dir==posixpath.dirname(item['path']) or target_dir.startswith(posixpath.dirname(item['path'])+'/')))
                    permitted=False
                    for item in visible_items:
                        article=ROOT / 'data' / 'articles' / (item['id']+'.json')
                        if not article.is_file():continue
                        body=json.loads(article.read_text(encoding='utf-8'))['body']
                        references=re.findall(r'!\[[^\]]*\]\(([^)]+)\)|<img[^>]+src=["\']([^"\']+)',body)
                        for markdown_src,html_src in references:
                            if resolve_attachment_ref(item, markdown_src or html_src)==path:
                                permitted=True;break
                        if permitted:break
                    if not permitted:self.json_response(403,{'message':'没有访问此附件的权限'});return
            self._cache_control = 'private, max-age=3600'
        if not public and not (path.startswith('/api/') or path.startswith('/data/articles/') or path.startswith('/note-files/') or path.startswith('/content-files/')):
            self.json_response(404,{'message':'Not found'});return
        if path.startswith("/api/articles/"):
            if not self.allowed_article(user,path.removeprefix('/api/articles/')):
                self.json_response(403,{'message':'没有访问此文档的权限'});return
            article_id = path.removeprefix("/api/articles/")
            with EDIT_LOCK:
                bundle = cached_index_bundle()
                item = bundle["items_by_id"].get(article_id)
                if not item:
                    self.json_response(404, {"message": "文章不存在"}); return
                try:
                    source = source_path_for(item).read_bytes()
                    copies = sum(identity == article_id for identity in bundle["raw"]["paths"].values())
                    self.json_response(200, {"body": source.decode("utf-8"), "revision": hashlib.sha256(source).hexdigest(), "copies": copies})
                except (ValueError, OSError) as error:
                    self.json_response(500, {"message": str(error)})
            return
        if path == "/api/health":
            self.json_response(200,{"ok":True,"judge":"ready" if VENV.exists() else "missing","supported":len(TESTS)}); return
        if path in SPA_ROUTES:
            self.serve_spa_html(path, query)
            return
        if HASHED_ASSET_RE.match(path) or (has_version_query and path in ('/favicon.ico', '/favicon.svg', '/favicon-16x16.png', '/favicon-32x32.png', '/apple-touch-icon.png', '/logo.svg', '/logo-mark.svg', '/assets/logo-warm.svg')):
            self._cache_control = "public, max-age=31536000, immutable"
        elif public:
            self._cache_control = "public, max-age=3600"
        if self.command=='HEAD':super().do_HEAD()
        else:super().do_GET()

    def send_head(self):
        # Public text assets are precompressed by the build; browsers and CDN edges
        # can cache content-hashed assets immutably or revalidate via ETag.
        target = Path(self.translate_path(self.path))
        if not target.is_file():
            return super().send_head()
        compressed = Path(str(target) + '.gz')
        use_gz = (
            target.suffix in ('.js', '.css', '.html', '.svg')
            and accepts_gzip(self.headers.get('Accept-Encoding'))
            and compressed.is_file()
            and compressed.stat().st_mtime_ns >= target.stat().st_mtime_ns
        )
        source = compressed if use_gz else target
        stat = source.stat()
        etag = f'"{stat.st_mtime_ns}-{stat.st_size}-{"gzip" if use_gz else "raw"}"'
        if self.if_none_match_hit(etag):
            self.send_not_modified(etag, cache_control=self._cache_control)
            return None
        handle = source.open('rb')
        self.send_response(200)
        self.send_header('Content-Type', self.guess_type(str(target)))
        if use_gz:
            self.send_header('Content-Encoding', 'gzip')
        self.send_header('Vary', 'Accept-Encoding')
        self.send_header('ETag', etag)
        self.send_header('Last-Modified', self.date_time_string(stat.st_mtime))
        self.send_header('Content-Length', str(stat.st_size))
        self.end_headers()
        return handle

    def do_HEAD(self):
        self.do_GET()

    def end_headers(self):
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Content-Security-Policy","default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        cache_control = self._cache_control
        self._cache_control = None
        if cache_control is None:
            cache_control = "no-store" if self.request_path().startswith(("/api/", "/data/", "/note-files/", "/content-files/")) else "no-cache"
        self.send_header("Cache-Control", cache_control)
        super().end_headers()

if __name__ == "__main__":
    accounts.initialize()
    personal_documents.initialize()
    parser=argparse.ArgumentParser()
    parser.add_argument("--host",default=HOST)
    parser.add_argument("--port",type=int,default=PORT)
    args=parser.parse_args()
    server=ThreadingHTTPServer((args.host,args.port),Handler)
    print(f"MyKB: http://{args.host}:{args.port} · {len(TESTS)} judgeable problems",flush=True)
    server.serve_forever()
