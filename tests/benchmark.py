"""Reproducible browser measurements for the production build. Uses Chromium CDP and psutil."""

import json
import platform
import threading
import time
import psutil
from browser import OUT, sync_playwright, server, launch, payload, button, errors


def modules(count, change=False):
    items = {}
    for i in range(count):
        folder = i // 20
        previous = f"../part{(i - 1) // 20}/f{i - 1}"
        lines = [
            f"import {{ sum{i - 1} as next }} from '{previous}'"
            if i
            else "const next = (a:number)=>a",
            f"export function sum{i}(a:number): number {{ /* {count} */",
            "  const value = next(a)",
            "  if (value > 10) return value - 1",
            "  return value + " + str(2 if i == 0 and change else 1),
            "}",
        ]
        items[f"project{2000 if change else count}/src/part{folder}/f{i}.ts"] = (
            "\n".join(lines)
        )
    return items


def html():
    return {
        "index.html": "\n".join(
            [
                "<style>.action { color:red }</style>",
                '<button class="action" onclick="f1(1)">Start</button>',
                *[f"<p>Row {i}</p>" for i in range(12000)],
                "<script>",
                "function f0(x){return x}",
                *[
                    f"function f{i}(x){{ return f{i - 1}(x)+1 }}"
                    for i in range(1, 2001)
                ],
                "</script>",
            ]
        )
    }


def measure():
    httpd, url = server()
    results = []
    try:
        with sync_playwright() as pw:
            b = launch(pw)
            page = b.new_page(viewport={"width": 1440, "height": 920})
            issues = errors(page)
            cdp = page.context.new_cdp_session(page)
            cdp.send("Performance.enable")
            page.goto(url)
            page.wait_for_function("document.documentElement.dataset.render")
            page.evaluate("navigator.serviceWorker.ready.then(r=>r.active.state)")
            base = psutil.Process()

            def rss():
                result = 0
                for p in base.children(recursive=True):
                    try:
                        if "chrom" in p.name():
                            result += p.memory_info().rss
                    except psutil.Error:
                        pass
                return result / 1048576

            print("Chromium", b.version, platform.machine(), flush=True)
            for name, files in [
                ("klein", modules(20)),
                ("mittel", modules(400)),
                ("gross", modules(2000)),
                ("geaendert", modules(2000, True)),
                ("html", html()),
            ]:
                button(page, "Importieren").click()
                archive = payload(name, files)
                readings = []
                stop = threading.Event()

                def sample():
                    while not stop.is_set():
                        readings.append(rss())
                        time.sleep(0.025)

                sampler = threading.Thread(target=sample, daemon=True)
                sampler.start()
                try:
                    page.get_by_test_id("zip").set_input_files(archive)
                    page.wait_for_function(
                        "(name)=>JSON.parse(document.documentElement.dataset.render).name===name",
                        arg=name,
                        timeout=90000,
                    )
                finally:
                    stop.set()
                    sampler.join()
                stats = page.evaluate(
                    "JSON.parse(document.documentElement.dataset.render)"
                )
                stats.update(
                    lines=sum(len(s.splitlines()) for s in files.values()),
                    bytes=sum(len(s.encode()) for s in files.values()),
                    drawn=page.locator("svg.map [data-node]").count(),
                    rssMiB=round(max(readings)),
                    jsHeapMiB=round(
                        cdp.send("Runtime.getHeapUsage")["usedSize"] / 1048576, 1
                    ),
                )
                if name == "geaendert":
                    assert stats["cached"] == 1999
                assert not issues, issues
                results.append(stats)
                print(stats, flush=True)
            (OUT / "benchmark.json").write_text(
                json.dumps({"chromium": b.version, "measurements": results}, indent=2)
            )
            b.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    measure()
