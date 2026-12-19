"""Measure an optional OPFS write and read, then remove the temporary file."""

from browser import server, sync_playwright, launch
from pathlib import Path
import json

httpd, url = server()
results = []
try:
    with sync_playwright() as pw:
        for b in [
            launch(pw),
            pw.webkit.launch(executable_path=pw.webkit.executable_path, headless=True),
        ]:
            p = b.new_page()
            p.goto(url)
            p.wait_for_function("document.documentElement.dataset.render")
            check = p.evaluate("""async()=>{
              if(!navigator.storage?.getDirectory)return {available:false}
              const root=await navigator.storage.getDirectory(),name='atlas-test-'+crypto.randomUUID()
              try{
                const data=new Uint8Array(8*1024*1024)
                data[0]=23;data[data.length-1]=67
                const begin=performance.now(),h=await root.getFileHandle(name,{create:true}),out=await h.createWritable()
                await out.write(data);await out.close()
                const turn=performance.now(),content=new Uint8Array(await (await h.getFile()).arrayBuffer())
                return {available:true,bytes:content.length,verified:content[0]===23&&content.at(-1)===67&&content.length===data.length,writeMs:Math.round(turn-begin),readMs:Math.round(performance.now()-turn)}
              }catch(e){return {error:String(e)}}finally{await root.removeEntry(name).catch(()=>{})}
            }""")
            result = dict(browser=b.browser_type.name, version=b.version, **check)
            results.append(result)
            print(result)
            b.close()
    (Path(__file__).parent.parent / "test-results" / "opfs.json").write_text(
        json.dumps(results, indent=2)
    )
finally:
    httpd.shutdown()
