import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';

const root = 'dist';
const output = process.argv[2] || 'artifacts/build';
const sha = data => createHash('sha256').update(data).digest('hex');
async function list(path) {
  const entries = await readdir(path, { withFileTypes: true });
  return (await Promise.all(entries.map(e => e.isDirectory() ? list(join(path, e.name)) : join(path, e.name)))).flat();
}
const seen = (await list(root)).map(file => relative(root, file).split(sep).join('/')).sort();
if (!seen.includes('index.html') || seen.some(file => /(?:production-archive|evidence|\.mp4)/.test(file))) throw new Error('Unexpected static build inventory');
const files = [];
for (const file of seen) {
  const data = await readFile(join(root, file));
  files.push({path:file,bytes:data.length,sha256:sha(data)});
}
const hashes = files.map(file => `${file.sha256}  ${file.path}`).join('\n')+'\n';
const build = {id:sha(hashes), algorithm:'sha256', files};
await mkdir(output,{recursive:true});
await writeFile(join(output,'SHA256SUMS'),hashes);
await writeFile(join(output,'build.json'),JSON.stringify(build,null,2)+'\n');
console.log(`Build ${build.id}, ${files.length} files`);
