"""Check multi-drag, persisted workspaces, compact rendering and real multi-touch CDP events."""

from browser import server, sync_playwright, launch, errors, button, expect
import re


def run(b, url):
    context = b.new_context(viewport={"width": 1440, "height": 920}, has_touch=True)
    p = context.new_page()
    issues = errors(p)
    p.goto(url)
    node = lambda name: p.locator(f'[data-node="{name}"]')
    a = node("src/App.tsx")
    c = node("src/components/Checkout.tsx")
    expect(a).to_be_visible(timeout=15000)

    def xy(el):
        return list(map(float, re.findall(r"[-+\d.]+", el.get_attribute("transform"))))

    a.click()
    c.click(modifiers=["Control"])
    initial = [xy(a), xy(c)]
    r = c.bounding_box()
    x, y = r["x"] + 11, r["y"] + 12
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + 24, y + 31, steps=6)
    p.mouse.up()
    p.wait_for_timeout(120)
    updated = [xy(a), xy(c)]
    assert (
        updated[0][0] > initial[0][0] + 10
        and abs((updated[1][0] - initial[1][0]) - (updated[0][0] - initial[0][0])) < 0.1
    )
    button(p.locator(".rail"), "Komponenten").click()
    p.locator(".tab").filter(has_text="Architektur").click()
    assert [xy(a), xy(c)] == updated
    p.keyboard.press("Control+s")
    expect(p.locator(".toast")).to_be_visible()
    p.reload()
    expect(a).to_be_visible()
    expect(p.locator(".tab")).to_have_count(2)
    assert [xy(a), xy(c)] == updated
    print("PASS  multi-drag, saved layout and workspace tabs")
    if b.browser_type.name == "chromium":
        p.set_viewport_size({"width": 1024, "height": 768})
        p.wait_for_timeout(350)
        layer = p.locator("[data-layer=graph]")
        old = layer.get_attribute("transform")
        session = context.new_cdp_session(p)

        def pinch(stage, d):
            points = (
                [{"x": 525 + x, "y": 380, "id": j + 1} for j, x in enumerate([-d, d])]
                if d
                else []
            )
            session.send(
                "Input.dispatchTouchEvent", {"type": stage, "touchPoints": points}
            )
            p.wait_for_timeout(65)

        pinch("touchStart", 75)
        for size in (90, 110, 145):
            pinch("touchMove", size)
        pinch("touchEnd", 0)
        expect(p.locator('button[title="Detailebene"]')).to_contain_text("Klassen")
        assert layer.get_attribute("transform") != old
        print("PASS  tablet pinch zoom and level transition")
    assert not issues, issues
    context.close()


if __name__ == "__main__":
    httpd, url = server()
    try:
        with sync_playwright() as pw:
            for browser in [
                launch(pw),
                pw.webkit.launch(
                    executable_path=pw.webkit.executable_path, headless=True
                ),
            ]:
                print(browser.browser_type.name, browser.version)
                run(browser, url)
                browser.close()
    finally:
        httpd.shutdown()
