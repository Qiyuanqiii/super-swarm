import test from 'node:test'
import assert from 'node:assert/strict'
import {appendFileSync,existsSync,readFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {configure} from '../tools/install.mjs'

function setup(t, name) {
  const home = mkdtempSync(join(tmpdir(),'dsh-蜂群 test-'))
  t.after(()=>rmSync(home,{recursive:true,force:true,maxRetries:3}))
  const profile = join(home,'profiles','desktop')
  mkdirSync(join(profile,'swarm'),{recursive:true})
  writeFileSync(join(profile,'package.json'),JSON.stringify({dsh:{profile:{bundles:['@deepseek-ai/dsh-desktop-host']}}}))
  const patch = join(profile,'cordis.patch.yml')
  const host = join(profile,'swarm','host.mjs')
  writeFileSync(host,'// previous')
  const first = '\uFEFF# 保留自定义预设\r\n- id: ui-theme\r\n  config:\r\n    preference: dark'
  const original = name ? first + '\r\n- insert:\r\n    - id: local-engineering-swarm\r\n      name: "' +
    (name === 'previous' ? pathToFileURL(host).href : name) + '"  # existing\r\n' : first
  writeFileSync(patch,original)
  return {home,patch,host,original,run:action=>configure(action,home)}
}

for (const previous of [false,true]) test('install, repeat and roll back '+(previous?'over previous plugin':'in clean profile'),t=>{
  const {run,patch,host,original} = setup(t,previous && 'previous')
  assert.equal(run('status').enabled,false)
  const {backup,directory} = run('install')
  assert.equal(readFileSync(join(backup,'cordis.patch.yml'),'utf8'),original)
  assert.equal(readFileSync(host,'utf8'),'// previous')
  assert.equal(run('status').enabled,true)
  assert.equal(run('install').changed,false)
  const now = readFileSync(patch,'utf8')
  assert.equal(now.split('local-engineering-swarm').length,2)
  assert.ok(now.includes(pathToFileURL(join(directory,'host.mjs')).href))
  const extra = '\r\n# unrelated change\r\n'
  appendFileSync(patch,extra)
  const removed = run('uninstall')
  assert.equal(removed.enabled,false)
  assert.equal(existsSync(directory),false)
  assert.equal(run('uninstall').changed,false)
  assert.equal(readFileSync(patch,'utf8'),original+extra)
  assert.equal(readFileSync(host,'utf8'),'// previous')
})

test('an initial empty YAML list can be installed and restored byte for byte',t=>{
  const {run,patch} = setup(t)
  const empty = '\uFEFF[]\r\n'
  writeFileSync(patch,empty)
  assert.equal(run('install').enabled,true)
  assert.ok(!readFileSync(patch,'utf8').includes('[]'))
  assert.equal(run('uninstall').changed,true)
  assert.equal(readFileSync(patch,'utf8'),empty)
  writeFileSync(patch,'key: unrelated\n')
  assert.throws(()=>run('install'),/无法识别/)
  assert.equal(readFileSync(patch,'utf8'),'key: unrelated\n')
})

test('unknown declarations and unmanaged files stay untouched',t=>{
  const conflict = setup(t,'file:///something/else.mjs')
  assert.throws(()=>conflict.run('install'),/不同的自定义/)
  assert.equal(readFileSync(conflict.patch,'utf8'),conflict.original)
  const simple = setup(t)
  const {directory} = simple.run('install')
  const custom = join(directory,'local.txt')
  writeFileSync(custom,'keep')
  assert.throws(()=>simple.run('install'),/本地改动/)
  assert.throws(()=>simple.run('uninstall'),/本地改动/)
  assert.equal(readFileSync(custom,'utf8'),'keep')
})
