import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const files = (await readdir('dist', { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile() && f.name !== 'sw.js')
  .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').replace(/^dist\//, './'))
  .sort()
const h = createHash('sha256')
for (const f of files) h.update(await readFile('dist/' + f))
const key = h.digest('hex').slice(0, 16)
await writeFile(
  'dist/sw.js',
  `const prefix='atlas-'+self.registration.scope+'-', version=prefix+'${key}', files=${JSON.stringify(files)};
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==version).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const r=e.request;
 if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
 e.respondWith(caches.open(version).then(async cache=>(await cache.match(r.mode==='navigate'?'./index.html':r))||fetch(r)));
});`,
)
