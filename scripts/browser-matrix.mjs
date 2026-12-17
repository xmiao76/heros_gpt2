import {spawn} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';

const out = resolve(process.env.DUEL_MATRIX_ARTIFACTS || 'artifacts/matrix');
await mkdir(out, {recursive: true});
const results = [];
for (const channel of ['chrome', 'msedge']) {
  for (const [width, height] of [[1280,720],[1920,1080]]) {
    const dir = join(out, `${channel}-${width}x${height}`);
    const cases = [];
    for (const name of ['exchange','duel']) {
      const command = `scripts/${name}-browser.mjs`;
      const code = await new Promise((resolve, reject) => {
        const program = spawn(process.execPath, [command], {stdio:'inherit',env:{...process.env,
          DUEL_CHANNEL:channel,DUEL_WIDTH:String(width),DUEL_HEIGHT:String(height),DUEL_ARTIFACTS:join(dir,name)}});
        program.once('error', reject); program.once('exit', resolve);
      });
      cases.push({name,exit:code});
    }
    results.push({channel,width,height,cases});
    await writeFile(join(out,'matrix.json'),JSON.stringify(results,null,2)+'\n');
  }
}
if (results.some(row => row.cases.some(test => test.exit !== 0))) process.exitCode = 1;
