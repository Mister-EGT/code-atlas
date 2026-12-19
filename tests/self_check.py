"""Import the application itself using the actual folder input in a Chromium session."""

from browser import ROOT, server, sync_playwright, launch, errors, button
import json

httpd, url = server()
try:
    with sync_playwright() as pw:
        browser = launch(pw)
        p = browser.new_page(viewport={"width": 1366, "height": 800})
        issues = errors(p)
        p.goto(url)
        p.wait_for_function("document.documentElement.dataset.render")
        button(p, "Importieren").click()
        p.get_by_test_id("folder").set_input_files(str(ROOT / "src"))
        p.wait_for_function(
            'JSON.parse(document.documentElement.dataset.render).name==="src"',
            timeout=25000,
        )
        print("self", p.evaluate("document.documentElement.dataset.render"), flush=True)
        button(p, "Exportieren").click()
        with p.expect_download() as downloaded:
            button(p.locator("dialog"), "JSON").click()
        model = json.loads(downloaded.value.path().read_bytes())
        failures = [f for f in model["findings"] if f["level"] == "error"]
        assert not failures, failures
        assert any(
            e["from"] == "main.tsx" and e["to"] == "App.tsx" for e in model["edges"]
        )
        assert any(
            e["type"] == "renders"
            and "Inspector" in e["to"]
            and e["confidence"] == "exact"
            for e in model["edges"]
        )
        assert not issues, issues
        print("PASS  complete source directory, main.tsx → App.tsx and <Inspector/>")
        browser.close()
finally:
    httpd.shutdown()
