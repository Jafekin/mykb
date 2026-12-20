"""Verify 1:1 byte-for-byte SSR/CSR parity for the personal intro homepage."""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import accounts  # noqa: E402
import serve  # noqa: E402


class HomeParityTest(unittest.TestCase):
    def assert_parity(self, profile, site_name, counts, is_admin, intro):
        now_ms = 1797786522000  # Fixed UTC timestamp for deterministic clock
        py_html = serve.render_home_html(
            profile,
            site_name,
            counts,
            is_admin=is_admin,
            ssr=False,
            intro=intro,
            now_ms=now_ms,
        )
        payload = json.dumps(
            {
                "profile": profile,
                "siteName": site_name,
                "counts": counts,
                "isAdmin": is_admin,
                "intro": intro,
                "nowMs": now_ms,
            },
            ensure_ascii=False,
        )
        js_code = (
            'import { renderHomeMarkup } from "./src/home-markup.js";'
            'const input = JSON.parse(process.argv[1]);'
            'process.stdout.write(renderHomeMarkup(input.profile, input.siteName, input.counts, input.isAdmin, { intro: input.intro, nowMs: input.nowMs }));'
        )
        res = subprocess.run(
            ["node", "--input-type=module", "-e", js_code, payload],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertEqual(py_html, res.stdout)

    def test_jafekin_full_profile_parity(self):
        profile = accounts.default_profile("Jafekin’s Knowledge Base")
        counts = {"notes": 42, "papers": 810, "news": 120, "learning": 15, "interview": 180, "problems": 117}
        for is_admin in (True, False):
            for intro in (True, False):
                self.assert_parity(profile, "Jafekin's Knowledge Base", counts, is_admin, intro)

    def test_generic_empty_projects_parity(self):
        profile = accounts.default_profile("MyKB")
        counts = {"notes": 3, "papers": 0, "saved": 2}
        self.assert_parity(profile, "MyKB", counts, True, False)
        self.assert_parity(profile, "MyKB", counts, False, True)


if __name__ == "__main__":
    unittest.main()
