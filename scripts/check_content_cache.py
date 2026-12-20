"""Verify index reuse and invalidation against a disposable knowledge base."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class CacheTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        scripts = self.root / 'scripts'
        scripts.mkdir()
        for name in ('config.py', 'import_content.py', 'content_cache.py', 'markdown_title.py', 'judge_tests.py'):
            shutil.copyfile(Path(__file__).parent / name, scripts / name)
        self.notes = self.root / 'knowledge-base/note'
        self.notes.mkdir(parents=True)
        self.article = self.notes / 'test.md'
        self.article.write_text('# Original\n\nText\n')
        self.asset = self.notes / 'assets/picture.txt'
        self.asset.parent.mkdir()
        self.asset.write_text('image fixture')
        self.env = {key: value for key, value in os.environ.items() if not key.startswith('MYKB_') and key not in ('JAFEKIN_NOTES', 'LLMFORGE_CONTENT')}
        self.build()

    def tearDown(self):
        self.tmp.cleanup()

    def build(self, *args):
        return json.loads(subprocess.check_output(['python3', str(self.root / 'scripts/import_content.py'), *args], env=self.env))

    def index(self):
        return json.loads((self.root / 'dist/data/index.json').read_text())

    def test_unchanged_reuses_cache(self):
        before = self.index()
        index_time = (self.root / 'dist/data/index.json').stat().st_mtime_ns
        self.assertTrue(self.build()['cached'])
        self.assertEqual(self.index(), before)
        self.assertEqual((self.root / 'dist/data/index.json').stat().st_mtime_ns, index_time)

    def test_add_edit_delete(self):
        self.article.write_text('# Updated\n')
        self.assertEqual(self.build()['documents'], 1)
        self.assertEqual(self.index()['items'][0]['title'], 'Updated')
        second = self.notes / 'second.md'
        second.write_text('# Second\n')
        self.assertEqual(self.build()['documents'], 2)
        second.unlink()
        self.assertEqual(self.build()['documents'], 1)
        self.assertEqual(len(list((self.root / 'dist/data/articles').glob('*.json'))), 1)

    def test_creation_time_survives_edits_and_migration(self):
        before = self.index()['items'][0]['createdAt']
        self.article.write_text('# Changed creation fixture\n')
        self.build()
        self.assertEqual(self.index()['items'][0]['createdAt'], before)
        old = self.index()
        old.pop('creationTimeVersion')
        old['items'][0].pop('createdAt')
        (self.root / 'dist/data/index.json').write_text(json.dumps(old))
        self.assertNotIn('cached', self.build())
        self.assertTrue(self.index()['items'][0]['createdAt'])

    def test_paper_creation_time_uses_publication_date(self):
        paper = self.root / 'knowledge-base/最新论文/paper.md'
        paper.parent.mkdir(parents=True)
        paper.write_text('# Paper\n\n**发布日期**：2024-01-15\n')
        self.build()
        item = next(item for item in self.index()['items'] if item['section'] == 'papers')
        self.assertEqual(item['createdAt'], '2024-01-15')
        paper.write_text('# Paper\n\n**发布日期**：2023-12-01\n')
        self.build()
        item = next(item for item in self.index()['items'] if item['section'] == 'papers')
        self.assertEqual(item['createdAt'], '2023-12-01')
        paper.write_text('# Paper\n\nNo publication date\n')
        self.build()
        item = next(item for item in self.index()['items'] if item['section'] == 'papers')
        self.assertEqual(item['createdAt'], '')

    def test_assets_and_hidden_cache(self):
        output = self.root / 'dist/note-files/assets/picture.txt'
        before = output.stat().st_mtime_ns
        self.article.write_text('# Modified\n')
        self.build()
        self.assertEqual(output.stat().st_mtime_ns, before)
        self.asset.write_text('new image data')
        self.build()
        self.assertEqual(output.read_text(), 'new image data')
        self.asset.unlink()
        self.build()
        self.assertFalse(output.exists())
        (self.notes / '.DS_Store').write_text('ignored')
        self.assertTrue(self.build()['cached'])

    def test_content_section_assets_and_cache(self):
        paper = self.root / 'knowledge-base/最新论文/智能体 Agent/paper.md'
        asset = paper.parent / 'assets/fig1.png'
        asset.parent.mkdir(parents=True)
        paper.write_text('# Paper\n\n![fig](assets/fig1.png)\n')
        asset.write_bytes(b'png-v1')
        self.build()
        output = self.root / 'dist/content-files/04-论文/智能体 Agent/assets/fig1.png'
        self.assertEqual(output.read_bytes(), b'png-v1')
        self.assertTrue(self.build()['cached'])
        asset.write_bytes(b'png-v2-longer')
        self.build()
        self.assertEqual(output.read_bytes(), b'png-v2-longer')
        asset.unlink()
        self.build()
        self.assertFalse(output.exists())
        (paper.parent / '.DS_Store').write_text('ignored')
        self.assertTrue(self.build()['cached'])

    def test_news_section_indexing_and_assets(self):
        news = self.root / 'knowledge-base/新闻/行业动态/brief.md'
        asset = news.parent / 'assets/cover.png'
        asset.parent.mkdir(parents=True)
        news.write_text(
            '# AI News\n\n'
            '**发布时间**：2026-12-20 14:30  \n'
            '**公司**：OpenAI、Anthropic  \n'
            '**标签**：模型发布、Agent  \n'
            '**来源**：[Official Blog](https://example.com/post)\n\n'
            '**一句话摘要**：关键发布摘要。\n\n'
            '![cover](assets/cover.png)\n'
        )
        asset.write_bytes(b'news-png')
        self.build()
        item = next(item for item in self.index()['items'] if item['section'] == 'news')
        self.assertEqual(item['category'], '行业动态')
        self.assertEqual(item['path'], '05-新闻/行业动态/brief.md')
        self.assertEqual(item['date'], '2026-12-20 14:30')
        self.assertEqual(item['createdAt'], '2026-12-20T14:30:00+08:00')
        self.assertEqual(item['companies'], ['OpenAI', 'Anthropic'])
        self.assertEqual(item['tags'], ['模型发布', 'Agent'])
        self.assertEqual(item['source'], 'Official Blog')
        self.assertEqual(item['sourceUrl'], 'https://example.com/post')
        self.assertEqual(item['excerpt'], '关键发布摘要。')
        output = self.root / 'dist/content-files/05-新闻/行业动态/assets/cover.png'
        self.assertEqual(output.read_bytes(), b'news-png')
        self.assertTrue(self.build()['cached'])
        news.write_text('# AI News\n\n**发布时间**：2026-12-21 09:05\n**公司**：DeepSeek\n')
        self.build()
        updated = next(item for item in self.index()['items'] if item['section'] == 'news')
        self.assertEqual(updated['date'], '2026-12-21 09:05')
        self.assertEqual(updated['createdAt'], '2026-12-21T09:05:00+08:00')
        self.assertEqual(updated['companies'], ['DeepSeek'])

    def test_force_rebuild(self):
        before = self.index()['generatedAt']
        self.build('--force')
        self.assertNotEqual(self.index()['generatedAt'], before)

    def test_concurrent_builds(self):
        self.article.write_text('# Concurrent\n')
        command = ['python3', str(self.root / 'scripts/import_content.py')]
        first = subprocess.Popen(command, env=self.env, stdout=subprocess.PIPE)
        second = subprocess.Popen(command, env=self.env, stdout=subprocess.PIPE)
        outputs = [json.loads(first.communicate(timeout=20)[0]), json.loads(second.communicate(timeout=20)[0])]
        self.assertEqual(first.returncode, 0)
        self.assertEqual(second.returncode, 0)
        self.assertEqual(sum(bool(item.get('cached')) for item in outputs), 1)
        self.assertEqual(self.index()['items'][0]['title'], 'Concurrent')


if __name__ == '__main__':
    unittest.main()
