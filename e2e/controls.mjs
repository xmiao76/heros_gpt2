// Integration tests against the dev server. Fixtures stage only the last
// sliver of HP and simultaneous contacts; no result, record or DOM is faked.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const dir = process.env.CONTROLS_DIR || '.work/controls'
await mkdir(dir, { recursive:true })
const browser = await chromium.launch({channel:'chrome'})
const viewport = {width:1280,height:720}
const errors = []
const log = []
try {
  const page = await browser.newPage({viewport})
  page.on('pageerror', e=>errors.push(e.message))
  page.on('response', r=>{ if(r.status()>=400) errors.push(`${r.status()} ${r.url()}`) })
  const { keyboard:keys } = page
  const press = code => keys.press(code)
  const until = fn => page.waitForFunction(fn, undefined, {timeout:4800})
  const capture = async name => {
    await page.screenshot({path:`${dir}/${name}.png`})
    const { tick, mode, player, boss, bestCombo } = await page.evaluate(()=>window.duel)
    log.push({name, tick, mode, playerHP:player.hp, bossHP:boss.hp, bestCombo})
  }
  const launch = async () => {
    await page.goto('http://127.0.0.1:43816')
    await until(()=>window.duel)
    assert(await page.isVisible('#opening'))
  }
  const retry = async () => {
    await press('Enter')
    await until(()=>duel.tick>=6)
    const d = await page.evaluate(()=>window.duel)
    assert.deepEqual([d.mode, d.player.hp, d.boss.hp, d.bestCombo, d.combo, d.player.action, d.player.x, d.phase],
      ['fight',100,1200,0,0,'idle',435,1])
  }
  const reset = async () => { await press('Escape'); await press('r'); await until(()=>duel.mode==='fight' && duel.tick>2) }
  const move = async (code, fn) => { await keys.down(code); await until(fn); await keys.up(code) }
  await launch()
  await capture('opening')
  await press('Enter'); await press('p')
  assert(await page.isVisible('#paused')); await capture('pause')
  await press('Escape')
  await move('ArrowUp',()=>duel.player.y<444); await move('s',()=>duel.player.y>477)
  await move('a',()=>duel.player.x<400); await move('ArrowRight',()=>duel.player.x>440)
  await keys.down('d')
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await until(()=>duel.mode==='paused')
  const frozen = await page.evaluate(()=>window.duel)
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await press('k'); await press('j')
  assert.deepEqual(await page.evaluate(()=>window.duel), frozen)
  await press('Enter'); await until(()=>duel.player.action==='idle')
  await keys.up('d'); assert.equal(await page.evaluate(()=>duel.player.x),frozen.player.x)
  await reset()
  for (const code of ['ArrowRight','a']) {
    await press(code); await press(code)
    await until(()=>duel.player.action==='dash')
    assert.equal(await page.evaluate(()=>duel.player.face), code==='a'?-1:1)
    await press('j');await until(()=>duel.player.action==='shoulder')
    await reset()
  }
  for (const moving of [false,true]) {
    if (moving) await keys.down('d')
    await keys.down('k'); await until(()=>duel.player.z>55)
    await press('j'); await until(()=>duel.player.action==='kick')
    assert.equal(await page.evaluate(()=>duel.player.x>435),moving)
    await keys.up('k'); await keys.up('d'); await until(()=>duel.player.z===0)
    await reset()
  }
  for(const chord of ['j+k','k+j']) {
    await press(chord);await until(()=>duel.player.action==='burst' && duel.player.age>22)
    assert.equal(await page.evaluate(()=>duel.player.hp),100)
    await reset()
  }
  await move('d',()=>duel.player.x>=565)
  await press('k+j');await until(()=>duel.player.hp===95)
  await reset()
  await move('d',()=>duel.player.x>=508)
  for(let i=1;i<=4;i++) {
    await press('j');await page.waitForFunction(n=>duel.combo===n,i,{timeout:2000})
  }
  assert.equal(await page.evaluate(()=>duel.boss.action),'down')
  await capture('chain')
  await reset()
  await press('m'); assert(await page.isVisible('#mute'))
  // No test-only win/lose hooks. Start just before each lethal exchange.
  async function finish(result) {
    await keys.down('ArrowDown')
    await page.evaluate(result=>{
      const {player:p,boss:b}=duel
      b.x=p.x+175;b.y=p.y
      if(result!=='defeat') {b.hp=12;p.enter('cut');p.age=16}
      if(result!=='victory') {p.hp=12;b.enter('rush');b.age=38}
    },result)
    await until(()=>!document.getElementById('result').hidden)
    assert.equal(await page.evaluate(()=>duel.mode),result)
    assert.equal((await page.textContent('#outcome')).toLowerCase(),result)
    await page.waitForTimeout(1450) // show settled poses, not just the KO frame
    await capture(result)
    await retry();await keys.up('ArrowDown')
    assert.equal(await page.evaluate(()=>duel.player.y),466)
  }
  for (const result of ['draw','defeat','victory']) await finish(result)
  const saved = await page.evaluate(()=>JSON.parse(localStorage.getItem('huarong-road:v1')))
  assert.deepEqual(saved,{longest:4,fastest:log.at(-1).tick,muted:true})
  await launch(); assert(await page.isVisible('#mute'));await press('Enter');await press('p')
  assert.match(await page.textContent('#pause-longest'),/4/)
  await press('m'); assert(!await page.isVisible('#mute'))
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Denied','SecurityError')}}))
  await launch();await retry();await press('m');await finish('victory')
  assert.deepEqual(errors,[])
  console.log('Controls, focus, four-hit chain, chord priority, outcomes, retries and records passed',log)
  await writeFile(`${dir}/browser.json`,JSON.stringify({browser:browser.version(),viewport,log,saved,errors},null,2)+'\n')
} finally {await browser.close()}
