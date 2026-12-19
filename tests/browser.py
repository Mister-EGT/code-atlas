"""Run against the production files using Playwright for Python. No public network needed."""

from __future__ import annotations

import io
import json
import os
import threading
import zipfile
import xml.etree.ElementTree as ET
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "test-results"
OUT.mkdir(exist_ok=True)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def server():
    httpd = ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Handler, directory=ROOT / "dist")
    )
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, "http://127.0.0.1:%s/" % httpd.server_address[1]


def launch(pw):
    path = os.environ.get("CHROME_BIN")
    return pw.chromium.launch(
        headless=True,
        executable_path=path or None,
        args=["--disable-dev-shm-usage", "--disable-gpu"],
    )


def payload(name, files):
    raw = io.BytesIO()
    with zipfile.ZipFile(raw, mode="w", compression=zipfile.ZIP_DEFLATED) as z:
        for path, body in files.items():
            z.writestr(path, body)
    return dict(name=name + ".zip", mimeType="application/zip", buffer=raw.getvalue())


def button(scope, name):
    return scope.get_by_role("button", name=name, exact=True)


def errors(page):
    issues = []
    page.on("pageerror", lambda e: issues.append(str(e)))
    page.on(
        "console", lambda msg: issues.append(msg.text) if msg.type == "error" else None
    )
    return issues


def run_desktop(browser, url):
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 910}, accept_downloads=True
    )
    page = ctx.new_page()
    page.set_default_timeout(6500)
    issues = errors(page)
    page.goto(url)
    nodes = page.locator("svg.map [data-node]")
    expect(nodes).to_have_count(11)
    assert page.evaluate("document.documentElement.scrollWidth===innerWidth")
    page.evaluate("navigator.serviceWorker.ready.then(r=>r.active.state)")
    page.wait_for_function("!!navigator.serviceWorker.controller")
    print("PASS  production boot + service worker", flush=True)
    side = page.locator(".rail")
    ins = page.locator(".inspector")
    for name in [
        "Abhängigkeiten",
        "Aufrufgraph",
        "Datenfluss",
        "Komponenten",
        "Ereignisse",
        "API-Karte",
        "Datenbank",
        "CSS-Struktur",
        "Treemap",
        "Architektur",
    ]:
        button(side, name).click()
        expect(nodes.first).to_be_visible()
        assert nodes.count() <= 90
        if name == "API-Karte":
            expect(
                page.locator("[data-node]").filter(has_text="/api/orders").first
            ).to_be_visible()
    print("PASS  all 10 views", flush=True)
    page.locator('[data-node="src/store/cartStore.ts"]').click()
    button(ins, "Impact").click()
    expect(ins.get_by_text("Betroffene Elemente", exact=False)).to_be_visible()
    assert nodes.count() >= 5
    button(side, "Architektur").click()
    page.locator('[data-node="src/App.tsx"]').click(button="right")
    button(page.locator(".popup"), "Quellcode öffnen").click()
    expect(page.locator(".monaco-editor").first).to_be_visible(timeout=12000)
    expect(page.locator(".codebar")).to_contain_text("src/App.tsx")
    button(page, "Zur Karte").click()
    button(side, "Architektur").click()
    page.keyboard.press("Control+k")
    page.locator('dialog input[aria-label="Suchbegriff"]').fill("cartTotal")
    page.locator("dialog .hit").first.locator("button").first.click()
    expect(ins.locator("h2")).to_have_text("cartTotal")
    button(ins, "Quellcode").first.click()
    expect(page.locator(".codebar code")).to_have_text("L30")
    button(page, "Zur Karte").click()
    page.keyboard.press("Control+p")
    page.locator("dialog input").first.fill("Karte zurück")
    page.keyboard.press("Enter")
    expect(page.locator("dialog")).to_have_count(0)
    print("PASS  impact, context menu, Monaco L30, search, commands", flush=True)
    button(page, "Filter").click()
    page.locator("dialog").get_by_text("Auch isolierte Elemente anzeigen").click()
    button(page, "Anwenden").click()
    expect(nodes).to_have_count(11)
    for name in ["Horizontal", "Kreis", "Raster", "Hierarchisch"]:
        page.locator('button[title="Layout"]').click()
        page.locator(".popup button").filter(has_text=name).click()
    button(page, "Vergrößern").click()
    button(page, "Karte einpassen").last.click()
    button(page, "Vollbild").click()
    expect(page.locator("header")).to_have_count(0)
    page.keyboard.press("Escape")
    button(page, "Helles Design").click()
    expect(page.locator("html")).to_have_attribute("data-theme", "light")
    page.locator('[title="Detailebene"]').click()
    page.locator(".popup button").filter(has_text="Module").click()
    expect(page.locator('svg.map [data-node^="dir:"]').first).to_be_visible()
    page.locator("svg.map [data-edge]").first.evaluate("""el=>{
        const pt=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM());
        window.__edge=[pt.x,pt.y]
    }""")
    x, y = page.evaluate("window.__edge")
    page.mouse.click(x, y)
    expect(page.locator(".inspector .identity")).to_contain_text("Import")
    page.locator('[title="Detailebene"]').click()
    page.locator(".popup button").filter(has_text="Dateien").click()
    print("PASS  layout, module drilldown, filters, full screen, theme", flush=True)
    for label, ext in [
        ("SVG", "svg"),
        ("PNG", "png"),
        ("PDF", "pdf"),
        ("Markdown", "md"),
        ("Mermaid", "mmd"),
        ("GraphML", "graphml"),
        ("JSON", "json"),
        ("CSV", "csv"),
    ]:
        button(page, "Exportieren").click()
        with page.expect_download(timeout=12000) as downloaded:
            button(page.locator("dialog"), label).click()
        download = downloaded.value
        assert download.suggested_filename.endswith("." + ext)
        content = download.path().read_bytes()
        if ext in ["svg", "graphml"]:
            ET.fromstring(content)
        if ext == "pdf":
            assert content.startswith(b"%PDF")
        if ext == "png":
            assert content[:4] == b"\x89PNG"
        if ext == "json":
            assert json.loads(content)["items"]
        assert len(content) > 100
    print("PASS  8 exports incl. PDF, PNG and XML validation", flush=True)
    seen = []

    def mock(route):
        seen.append(route.request.post_data_json)
        route.fulfill(
            json={"choices": [{"message": {"content": "Prüfergebnis"}}]},
            headers={"Access-Control-Allow-Origin": "*"},
        )

    page.route("https://assistant.test/**", mock)
    button(side, "KI-Assistent").click()
    d = page.locator("dialog")
    d.locator("input").nth(0).fill("https://assistant.test/v1")
    d.locator("input").nth(1).fill("local")
    expect(button(d, "Senden")).to_be_disabled()
    assert not seen
    d.locator("input[type=checkbox]").last.check()
    button(d, "Senden").click()
    expect(d.get_by_text("Prüfergebnis")).to_be_visible()
    expect(button(d, "Senden")).to_be_disabled()
    assert len(seen) == 1 and '"source":' not in seen[0]["messages"][1]["content"]
    page.keyboard.press("Escape")
    print("PASS  AI disabled before consent, single use, no source field", flush=True)
    fixture = {
        "src/main.ts": "import {sum} from './math'\nexport const answer = sum(1,2)",
        "src/math.ts": "export function sum(a:number,b:number) { return a+b }",
        "src/skip.ts": "export const skip = 1",
        ".gitignore": "**/skip.ts",
    }
    button(page, "Importieren").click()
    page.get_by_test_id("zip").set_input_files(payload("Teststand", fixture))
    expect(page.locator(".projectbtn")).to_contain_text("Teststand")
    expect(nodes).to_have_count(2)
    page.keyboard.press("Control+s")
    expect(page.locator(".toast")).to_be_visible()
    ctx.set_offline(True)
    page.reload()
    expect(page.locator(".projectbtn")).to_contain_text("Teststand")
    expect(page.locator("html")).to_have_attribute("data-theme", "light")
    button(ins, "Quellcode").first.click()
    expect(page.locator(".monaco-editor").first).to_be_visible()
    button(page, "Zur Karte").click()
    button(page.locator(".bottom"), "Vergleich").click()
    button(page, "Basisversion wählen").click()
    button(d, "Lokal").click()
    page.get_by_test_id("zip").set_input_files(
        payload(
            "Vorher",
            {"src/old.ts": "export function sum(a:number,b:number) { return a+b }"},
        )
    )
    expect(page.locator(".comparebar")).to_contain_text("Vorher")
    expect(page.locator(".bottom .finding").first).to_be_visible()
    expect(page.locator('svg.map [data-node="src/old.ts"]')).to_contain_text("Entfernt")
    page.locator('svg.map [data-node="src/old.ts"]').click()
    expect(page.locator(".codebar")).to_contain_text("src/old.ts")
    button(page, "Zur Karte").click()
    button(page.locator(".bottom"), "Vergleich").click()
    button(page, "Importieren").click()
    page.get_by_test_id("files").set_input_files(
        dict(
            name="offline.py",
            mimeType="text/plain",
            buffer=b"def start():\n    return 42\n",
        )
    )
    expect(page.locator(".projectbtn")).to_contain_text("offline.py")
    expect(page.locator("[data-node]").filter(has_text="start").first).to_be_visible()
    page.keyboard.press("Control+k")
    page.locator("dialog input").first.fill("return 42")
    expect(page.locator("dialog .hit").first).to_be_visible()
    page.keyboard.press("Escape")
    button(page, "Exportieren").click()
    with page.expect_download():
        button(d, "PDF").click()
    print(
        "PASS  ZIP, exclusions, IndexedDB, offline reload, compare, Python WASM, search, Monaco, PDF",
        flush=True,
    )
    page.locator('[data-node="offline.py"]').click(button="right")
    with page.expect_file_chooser() as picker:
        button(page.locator(".popup"), "Datei im Projekt aktualisieren").click()
    picker.value.set_files(
        dict(
            name="offline.py",
            mimeType="text/plain",
            buffer=b"def start():\n    return 1024\n",
        )
    )
    expect(page.locator(".comparebar")).to_contain_text("offline.py")
    page.wait_for_function(
        "JSON.parse(document.documentElement.dataset.render).incremental===1"
    )
    expect(page.locator(".finding.changed").first).to_be_visible()
    print(
        "PASS  replace single Python file offline + incremental syntax tree", flush=True
    )
    ctx.set_offline(False)
    page.route(
        "https://api.github.com/**",
        lambda route: route.fulfill(
            json={"sha": "a" * 40}
            if "/commits/" in route.request.url
            else {
                "tree": [
                    {"type": "blob", "path": "index.js", "size": 20, "mode": "100644"}
                ]
            },
            headers={"Access-Control-Allow-Origin": "*"},
        ),
    )
    page.route(
        "https://raw.githubusercontent.com/**",
        lambda route: route.fulfill(
            body="export function run(){}", headers={"Access-Control-Allow-Origin": "*"}
        ),
    )
    button(page, "Importieren").click()
    button(d, "GitHub").click()
    d.locator("input").first.fill("demo/repo")
    button(d, "Import starten").click()
    expect(page.locator(".projectbtn")).to_contain_text("demo/repo")
    print(
        "PASS  GitHub public tree and raw import with controlled API responses",
        flush=True,
    )
    assert not issues, issues
    ctx.close()


def run_touch(browser, url):
    for w, h in [(1024, 768), (820, 1180), (390, 844), (320, 660)]:
        ctx = browser.new_context(
            viewport={"width": w, "height": h},
            has_touch=True,
            is_mobile=True,
            device_scale_factor=1,
        )
        p = ctx.new_page()
        p.set_default_timeout(5500)
        issues = errors(p)
        p.goto(url)
        p.locator('[data-node="src/store/cartStore.ts"]').tap()
        button(p, "Inspektor").tap()
        expect(p.locator(".inspector h2")).to_have_text("cartStore.ts")
        button(p, "Inspektor schließen").tap()
        button(p, "Projektleiste").tap()
        button(p.locator(".rail"), "Komponenten").tap()
        expect(p.locator(".tab.active")).to_have_text("Komponenten")
        button(p, "Vergrößern").tap()
        button(p, "Filter").tap()
        button(p, "Anwenden").tap()
        p.locator(".importbtn").tap()
        assert p.locator("dialog").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        button(p.locator("dialog"), "Schließen").tap()
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        assert not issues, issues
        print(f"PASS  touch viewport {w} × {h}", flush=True)
        ctx.close()


if __name__ == "__main__":
    httpd, url = server()
    try:
        with sync_playwright() as pw:
            browser = launch(pw)
            run_desktop(browser, url)
            run_touch(browser, url)
            browser.close()
    finally:
        httpd.shutdown()
