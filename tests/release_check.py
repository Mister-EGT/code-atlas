"""Verify the shipped ZIP in isolation using just its static server and Playwright."""

from pathlib import Path
import json
import re
import subprocess
import sys
import tempfile
from zipfile import ZipFile

from browser import ROOT, sync_playwright, launch, expect, errors, button


def check(archive):
    with tempfile.TemporaryDirectory() as td, ZipFile(archive) as z:
        assert z.testzip() is None
        expected = "Code-Atlas-v1.1.0"
        assert all(
            path.startswith(expected + "/")
            and ".." not in Path(path).parts
            and "node_modules" not in Path(path).parts
            for path in z.namelist()
        )
        z.extractall(td)
        base = Path(td) / expected
        for path in [
            "Start-Windows.cmd",
            "start.py",
            "src/App.tsx",
            "README.md",
            "docs/ARCHITEKTUR.md",
            "docs/PRUEFBERICHT.md",
            "docs/BENCHMARKS.md",
            "docs/INTELLIGENCE.md",
            "CHANGELOG.md",
            "SCHNELLSTART.txt",
            "tests/regression.test.ts",
            "dist/index.html",
            "dist/sw.js",
            "dist/THIRD-PARTY-NOTICES.txt",
        ]:
            assert (base / path).is_file(), path
        for path in ["package.json", "package-lock.json"]:
            assert (
                json.loads((base / path).read_text(encoding="utf-8"))["version"]
                == "1.1.0"
            )
        for path in base.rglob("*.md"):
            for name in re.findall(r"\]\(([^)]+)\)", path.read_text(encoding="utf-8")):
                if not name.startswith(("http", "#")):
                    assert (path.parent / name).exists(), (path, name)
        dist = base / "dist"
        files = set(
            json.loads(
                re.search(
                    r"files=(\[.*?\]);",
                    (dist / "sw.js").read_text(encoding="utf-8"),
                ).group(1)
            )
        )
        assert files == {
            "./" + p.relative_to(dist).as_posix()
            for p in dist.rglob("*")
            if p.is_file() and p.name != "sw.js"
        }
        print(
            "PASS  ZIP CRC, version, documented local links and",
            len(files),
            "cached production files",
        )
        with sync_playwright() as pw:
            for engine in ("chromium", "webkit"):
                with subprocess.Popen(
                    [sys.executable, "start.py", "--port", "0"],
                    cwd=base,
                    stdout=subprocess.PIPE,
                    text=True,
                ) as host:
                    try:
                        url = host.stdout.readline().split()[2]
                        b = (
                            launch(pw)
                            if engine == "chromium"
                            else pw.webkit.launch(
                                executable_path=pw.webkit.executable_path, headless=True
                            )
                        )
                        page = b.new_page(viewport={"width": 1440, "height": 910})
                        issues = errors(page)
                        page.goto(url)
                        page.wait_for_function(
                            "document.documentElement.dataset.render && !!navigator.serviceWorker.controller"
                        )
                        expect(page.locator("svg.map [data-node]")).to_have_count(11)
                    finally:
                        host.terminate()
                        host.wait(timeout=10)
                page.reload()
                expect(page.locator("svg.map [data-node]")).to_have_count(
                    11, timeout=15000
                )
                button(page, "Analysewerkzeuge").click()
                expect(page.locator(".popup")).to_contain_text("Relationship Explorer")
                assert not issues, issues
                print(
                    "PASS ",
                    engine,
                    b.version,
                    "offline launch and tools from extracted archive",
                )
                b.close()


if __name__ == "__main__":
    check(
        Path(sys.argv[1])
        if len(sys.argv) > 1
        else ROOT.parent / "Code-Atlas-v1.1.0.zip"
    )
