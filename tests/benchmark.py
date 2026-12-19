"""Reproducible browser measurements for the production build. Uses Chromium CDP and psutil."""

import json, os, browser
from pathlib import Path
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


def dense():
    return {
        f"project/src/g{i // 8}/f{i}.ts": "\n".join(
            [
                f"import {{ work{j} }} from '../g{j // 8}/f{j}'"
                for j in range(max(0, i - 12), i)
            ]
            + [
                f"export function work{i}(data:number){{",
                "let result=data",
                *[
                    f"if(result > {j}) result=work{j}(result)"
                    for j in range(max(0, i - 12), i)
                ],
                "return result\n}",
            ]
        )
        for i in range(64)
    }


def mono():
    sources = {"project/package.json": '{"workspaces":["apps/*"]}'}
    for i in range(30):
        root = f"project/apps/shop{i}/"
        sources[root + "package.json"] = json.dumps(
            {"name": f"shop{i}", "dependencies": {"next": "15", "react": "19"}}
        )
        sources[root + "app/api/orders/route.ts"] = (
            "export function GET(){return Response.json([])}"
        )
        for j in range(10):
            sources[root + f"app/p{j}/page.tsx"] = (
                "'use client'\nimport {useState} from 'react'\nexport default function Page(){\n const [orders,setOrders]=useState([])\n async function load(){const res=await fetch('/api/orders');setOrders(await res.json())}\n return <button onClick={load}>{orders.length}</button>\n}"
            )
    return sources


def measure():
    previous = Path(
        os.environ.get("ATLAS_BASE", str(browser.ROOT.parent / "Code-Atlas-v1.0.0"))
    )
    target = os.environ.get("ATLAS_VERSION", "1.1")
    if target == "1.0":
        browser.ROOT = previous
    react = (
        {
            "project/" + f.relative_to(previous).as_posix(): f.read_text()
            for f in (previous / "src").rglob("*")
            if f.is_file()
        }
        if previous.exists()
        else {}
    )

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
                ("dicht", dense()),
                ("monorepo", mono()),
                *([("react", react)] if react else []),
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
            (OUT / ("benchmark-" + target + ".json")).write_text(
                json.dumps({"chromium": b.version, "measurements": results}, indent=2)
            )
            b.close()
    finally:
        httpd.shutdown()


if __name__ == "__main__":
    measure()
