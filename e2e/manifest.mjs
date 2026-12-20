import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { clips } from '../src/poses.ts'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

// The canonical manifest lives OUTSIDE the directory it identifies. No build
// timestamp or git revision is needed to recognize an identical deployment.
export async function identify(root = 'dist') {
  const files = {}
  let bytes = 0
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  for (const entry of entries) {
    if (entry.isDirectory()) continue
    assert(entry.isFile(), `Not a regular file: ${entry.name}`)
    const relative = `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').slice(root.length+1)
    assert(/^(index\.html|crest\.svg|assets\/index-[\w-]+\.(css|js)|art\/[a-z-]+\.(webp|json))$/.test(relative), relative)
    const raw = await readFile(`${root}/${relative}`)
    bytes += raw.length
    files[relative] = hash(raw)
  }
  const names = Object.keys(files).sort()
  const art = clips.flatMap(key => [`art/${key}.json`, `art/${key}.webp`])
  assert.deepEqual(names.filter(n => !n.startsWith('assets/')),
    ['index.html','crest.svg','art/road.webp',...art].sort())
  for (const ext of ['.js','.css']) assert.equal(names.filter(n => n.endsWith(ext)).length, 1)
  const manifest = names.map(n => `${files[n]}  ${n}\n`).join('')
  const digest = hash(manifest)
  return { files, bytes, manifest, digest, build: `hr-${digest.slice(0,16)}` }
}

export async function verifyHost(base, candidate) {
  const checked = []
  for (const [file, expected] of Object.entries(candidate.files)) {
    const url = new URL(file === 'index.html' ? '/' : file, base)
    const response = await fetch(url, { redirect:'error', signal:AbortSignal.timeout(30000) })
    assert.equal(response.status, 200, file)
    const content = new Uint8Array(await response.arrayBuffer())
    assert.equal(hash(content), expected, file)
    checked.push(file)
  }
  return checked.sort()
}
