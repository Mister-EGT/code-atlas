import { readFile, readdir, writeFile } from 'node:fs/promises'
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const notes = ['Code Atlas · third-party notices', 'Runtime dependencies and bundled assets']
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path || (pkg.dev && path !== 'node_modules/typescript')) continue
  const names = await readdir(path).catch(() => [])
  for (const name of names.filter((n) => /^(license|licence|copying|thirdpartynotices)/i.test(n))) {
    notes.push(
      path.split('node_modules/').pop() + ' ' + pkg.version + ' · ' + name,
      await readFile(path + '/' + name, 'utf8'),
    )
  }
}
notes.push('Tree-sitter grammars · license texts from the upstream grammar packages')
for (const name of (await readdir('docs/licenses')).sort())
  notes.push(name, await readFile('docs/licenses/' + name, 'utf8'))
await writeFile('dist/THIRD-PARTY-NOTICES.txt', notes.join('\n\n'))
