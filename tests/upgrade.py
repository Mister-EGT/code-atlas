"""Architecture Intelligence acceptance test with genuine project inputs and offline checks."""

from browser import (
    server,
    sync_playwright,
    launch,
    errors,
    payload,
    button,
    expect,
    OUT,
)
import json
import re
import sys


def inspect(browser, url, engine):
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 920}, accept_downloads=True, has_touch=True
    )
    p = ctx.new_page()
    p.set_default_timeout(10000)
    issues = errors(p)
    p.goto(url)
    p.wait_for_function("document.documentElement.dataset.render")
    p.wait_for_function("!!navigator.serviceWorker.controller")
    d = p.locator("dialog")

    def tool(label):
        button(p, "Analysewerkzeuge").click()
        p.locator(".popup button").filter(has_text=label).first.click()

    def close():
        button(d, "Schließen").click()

    def imported(name, files):
        button(p, "Importieren").click()
        p.get_by_test_id("zip").set_input_files(payload(name, files))
        p.wait_for_function(
            "(name)=>JSON.parse(document.documentElement.dataset.render).name===name",
            arg=name,
            timeout=60000,
        )

    try:
        # Keep camera, layout, selection and filters independent.
        layer = p.locator("[data-layer=graph]")
        button(p, "Vergrößern").click()
        previous = layer.get_attribute("transform")
        button(p.locator(".rail"), "Komponenten").click()
        p.locator("button[title='Layout']").click()
        button(p.locator(".popup"), "Radial").click()
        p.locator(".tab").filter(has_text="Architektur").click()
        expect(p.locator("button[title='Layout']")).to_contain_text("Hierarchisch")
        expect(layer).to_have_attribute("transform", previous)
        button(p, "Geteilte Ansicht").click()
        expect(p.locator(".codepane .monaco-editor").first).to_be_visible()
        button(p, "Teilung schließen").click()
        node = p.locator('[data-node="src/store/cartStore.ts"]')
        node.click(button="right")
        button(p.locator(".popup"), "Knoten fixieren").click()
        expect(node).to_contain_text("Fixiert")
        print("PASS  independent tab cameras, layout, split Monaco, pin")
        tool("Relationship Explorer")
        for label, name in [("Start", "submitOrder"), ("Ziel", "sendOrder")]:
            d.get_by_label(label + " filtern").fill(name)
        expect(d.locator(".pathbox").first).to_contain_text("Kürzester Pfad")
        expect(d.locator(".proof").first).to_contain_text("Aufruf")
        button(d, "Auf Karte zeigen").first.click()
        expect(p.locator("svg.map [data-node]")).to_have_count(2)
        tool("Graphabfrage")
        d.get_by_label("Abfrage").select_option("complex")
        d.locator("input[type=number]").fill("0")
        expect(d.locator(".queryrows button").first).to_be_visible()
        close()
        tool("Kontrollfluss")
        d.get_by_label("Funktion filtern").fill("submitOrder")
        expect(d.locator("[data-block]").first).to_be_visible()
        d.locator("[data-block]").filter(has_text="Aufruf").first.click()
        expect(d.locator(".cfgarea section")).to_contain_text("Aufruf")
        close()
        tool("Architekturregeln")
        d.get_by_label("Prüfung").select_option("complexity")
        d.get_by_label("Maximalwert").fill("1")
        button(d, "Regel hinzufügen").click()
        expect(d.locator(".proof").first).to_be_visible()
        button(d, "Regeln anwenden").click()
        tool("Agent Handoff")
        d.locator('input[type="checkbox"]').first.check()
        assert "Abnahme" in d.get_by_label("Auftrag").input_value()
        close()
        print("PASS  path evidence, query builder, CFG, rules, agent handoff")
        files = {
            "app.ts": "import {Service} from './service'\nexport function save(s:Service){ return s.run() }",
            "service.ts": "export class Service {run(){return 3}}",
            "dist/out.js": "1",
            "memo.txt": "result\n" * 1100,
        }
        imported("Alpha", files)
        tool("Projekte und Snapshots")
        button(d, "Snapshot speichern").click()
        expect(d.get_by_role("status")).to_contain_text("gespeichert")
        d.get_by_text("Importprotokoll", exact=False).click()
        expect(d.get_by_text("Ausschlussregel · dist/out.js")).to_be_visible()
        d.get_by_label("Analyseprofil").select_option("semantic")
        button(d, "Neu analysieren").click()
        expect(p.locator(".comparebar")).to_be_visible(timeout=25000)
        tool("Projekte und Snapshots")
        expect(d.get_by_text(re.compile("TypeScript · .*1 ergänzte"))).to_be_visible()
        d.get_by_text("Dateien und Ausschlüsse bearbeiten").click()
        d.locator("input[type=file]").first.set_input_files(
            [
                dict(
                    name="app.ts",
                    mimeType="text/plain",
                    buffer=b"export function save(s:string){ return s }",
                ),
                dict(
                    name="new.ts", mimeType="text/plain", buffer=b"export const view=1"
                ),
            ]
        )
        p.wait_for_function(
            "JSON.parse(document.documentElement.dataset.render).files===4"
        )
        button(p, "Diff").click()
        expect(d.locator(".monaco-diff-editor").first).to_be_visible()
        for ext in ["JSON", "Markdown", "PDF"]:
            with p.expect_download() as out:
                button(d, ext).click()
            content = out.value.path().read_bytes()
            if ext == "JSON":
                report = json.loads(content)
                assert any(
                    c["label"] == "save" and "Signatur" in c["detail"]
                    for c in report["changes"]
                )
            elif ext == "PDF":
                assert content.startswith(b"%PDF")
            else:
                assert b"new.ts" in content
        close()
        print(
            "PASS  timeline, omissions, compiler profile, file updates, Monaco diff, three report formats"
        )
        button(p, "Projekt durchsuchen").click()
        d.get_by_label("Suchbegriff", exact=True).fill("result")
        expect(d).to_contain_text("1100 Treffer")
        for _ in range(5):
            button(d, "Weiter").click()
        expect(d).to_contain_text("6 / 6")
        close()
        if engine == "webkit":
            # WPE network emulation prevents even service-worker-intercepted navigation.
            # Remove the actual HTTP origin instead, including its listening socket.
            httpd.shutdown()
            httpd.server_close()
        else:
            ctx.set_offline(True)
        p.reload()
        p.wait_for_function("document.documentElement.dataset.render")
        many = {f"src/f{i}.ts": f"import './f{(i + 1) % 340}'" for i in range(340)}
        imported("Large", many)
        p.locator('[title="Detailebene"]').click()
        p.locator(".popup button").filter(has_text="Dateien").click()
        group = p.locator("svg.map [data-node^='cluster:']").first
        expect(group).to_be_visible()
        group.dblclick()
        expect(p.locator("svg.map [data-node^='src/f']").first).to_be_visible()
        button(p, "Navigation zurück").click()
        expect(group).to_be_visible()
        print("PASS  1100 results, offline clusters, drilldown and navigation")
        imported(
            "Web",
            {
                "App.vue": '<script setup lang="ts">function save(){}</script><template><button @click="save"/></template>',
                "Demo.svelte": "<script>function load(){}</script><button on:click={load}>OK</button>",
                "base.scss": "$primary: #333; .app {color:$primary}",
            },
        )
        button(p, "Exportieren").click()
        with p.expect_download() as out:
            button(d, "JSON").click()
        model = json.loads(out.value.path().read_bytes())
        assert not [f for f in model["findings"] if f["level"] == "error"], model[
            "findings"
        ]
        assert len([e for e in model["edges"] if e["type"] == "listens"]) == 2
        assert not issues, issues
        print("PASS  offline Vue, Svelte, SCSS", engine)
    except Exception:
        print(p.locator("body").inner_text()[-1150:], issues)
        p.screenshot(path=str(OUT / ("failure-" + engine + ".png")))
        raise
    finally:
        ctx.close()


if __name__ == "__main__":
    httpd, url = server()
    try:
        with sync_playwright() as pw:
            for engine in sorted(sys.argv[1:] or ["chromium", "webkit"]):
                browser = (
                    launch(pw)
                    if engine == "chromium"
                    else pw.webkit.launch(
                        executable_path=pw.webkit.executable_path, headless=True
                    )
                )
                print(engine, browser.version)
                inspect(browser, url, engine)
                browser.close()
    finally:
        httpd.shutdown()
