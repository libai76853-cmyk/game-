import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { WebSocket } from 'ws'

test(
  'two clients share a wave, a separate realm is isolated, and purchases persist on reconnect',
  { timeout: 15000 },
  async (t) => {
    const server = spawn(process.execPath, ['server.js'], {
      env: { ...process.env, GAME_DB: ':memory:', PORT: 0 },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const peers = new Set()
    t.after(() => {
      for (const peer of peers) peer.terminate()
      server.kill()
    })
    const [line] = await once(server.stdout, 'data')
    const port = Number(line.toString().trim().split(' ').pop())
    assert.ok(port)
    const address = '127.0.0.1:' + port
    const populations = async () => await (await fetch('http://' + address + '/api/realms')).json()
    function connect(token, realm = 0, compact = false) {
      const ws = new WebSocket('ws://' + address + '/game')
      peers.add(ws)
      ws.on('open', () => ws.send(JSON.stringify({ t: 'join', token, realm, compact })))
      ws.on('close', () => peers.delete(ws))
      return ws
    }
    async function match(ws, ok) {
      while (ws.readyState < 2) {
        const [buf] = await once(ws, 'message')
        const data = JSON.parse(buf)
        if (data.players && ok(data)) return data
      }
      throw Error('Disconnected before observation')
    }
    const compact = connect(randomUUID(), 1, true)
    const initial = await match(compact, () => true)
    assert.ok(initial.p)
    assert.equal((await match(compact, () => true)).p, undefined)
    compact.send(JSON.stringify({ t: 'forgeAll' }))
    const update = await match(compact, (f) => !!f.p)
    assert.ok(update.p.gear[0] > 0)
    assert.equal((await match(compact, () => true)).p, undefined)
    compact.send(JSON.stringify({ t: 'travel', i: 1 }))
    const switched = await match(compact, (f) => f.mode === 1)
    assert.deepEqual(switched.p.gear, update.p.gear)
    compact.close()
    await once(compact, 'close')
    // A disconnect ends a run. Duplicate travel cannot spend another ticket
    // in a live run. An exhausted account stays in the original realm.
    const pilgrim = randomUUID()
    const firstRun = connect(pilgrim, 1)
    await match(firstRun, (f) => f.mode === 0)
    const enter = JSON.stringify({ t: 'travel', i: 4, room: 12, mods: { finisherPct: 9 } })
    firstRun.send(enter)
    firstRun.send(enter)
    const start = await match(firstRun, (f) => f.mode === 4)
    assert.equal(start.wave, 1)
    assert.equal(start.p.weekly.corridor.runs, 1)
    assert.deepEqual(start.trial.mods, {})
    firstRun.close()
    await once(firstRun, 'close')
    const otherRun = connect(pilgrim, 1)
    assert.equal((await match(otherRun, (f) => f.mode === 0)).p.weekly.corridor.runs, 1)
    for (let n = 2; n <= 3; n++) {
      otherRun.send(enter)
      const next = await match(otherRun, (f) => f.mode === 4)
      assert.equal(next.p.weekly.corridor.runs, n)
      otherRun.send(JSON.stringify({ t: 'travel', i: 0 }))
      await match(otherRun, (f) => f.mode === 0)
    }
    otherRun.send(enter)
    otherRun.send(JSON.stringify({ t: 'forgeAll' }))
    const denied = await match(otherRun, (f) => f.p.gear[0] > 0)
    assert.equal(denied.mode, 0)
    assert.equal(denied.p.weekly.corridor.runs, 3)
    otherRun.close()
    await once(otherRun, 'close')
    const key = randomUUID()
    const a = connect(key),
      b = connect(randomUUID()),
      c = connect(randomUUID(), 2)
    await match(a, (f) => f.players.length === 2)
    await match(c, (f) => f.players.length === 1)
    assert.deepEqual(await populations(), [2, 0, 1])
    const duplicate = connect(key, 1)
    const [code] = await once(duplicate, 'close')
    assert.equal(code, 4001)
    b.send(JSON.stringify({ t: 'auto' }))
    a.send(JSON.stringify({ t: 'auto' }))
    const first = await match(a, (f) => f.p.kills > 0)
    const second = await match(b, (f) => f.p.kills > 0)
    assert.equal(first.wave, second.wave)
    assert.equal(first.p.bag[0].slot, 0)
    a.send(JSON.stringify({ t: 'equipAll', i: 0 }))
    const worn = await match(a, (f) => !!f.p.outfit[0])
    assert.deepEqual(worn.p.outfit[0], first.p.bag[0])
    assert.ok((await match(c, () => true)).mobs.every((m) => m.hp === m.max))
    a.send(JSON.stringify({ t: 'forge', i: 0 }))
    const gear = await match(a, (f) => f.p.gear[0] === 1)
    a.send(JSON.stringify({ t: 'travel', i: 1 }))
    const race = await match(a, (f) => f.mode === 1)
    assert.equal(race.trial.gems.length, 8)
    assert.equal(race.p.gear[0], 1)
    assert.equal(race.players.length, 1)
    assert.deepEqual(await populations(), [1, 0, 1])
    const ally = await match(b, (f) => f.players.length === 1)
    assert.equal(ally.mode, 0)
    a.send(JSON.stringify({ t: 'travel', i: 2 }))
    const siege = await match(a, (f) => f.mode === 2)
    assert.equal(siege.trial.core, 100)
    assert.equal(siege.p.name, gear.p.name)
    a.send(JSON.stringify({ t: 'travel', i: 3, auto: true, floor: 777 }))
    const hunt = await match(a, (f) => f.mode === 3)
    assert.equal(hunt.players[0].auto, true)
    assert.equal(hunt.trial.floor, 1)
    assert.equal(hunt.mobs[0].sovereign, true)
    a.send(JSON.stringify({ t: 'forgeAll' }))
    const stronger = await match(a, (f) => f.p.gear[1] > 0)
    assert.ok(stronger.p.ore >= 0 && stronger.p.gold >= 0)
    a.send(JSON.stringify({ t: 'travel', i: 0 }))
    await match(a, (f) => f.mode === 0 && f.players.length === 2)
    a.close()
    await once(a, 'close')
    const rejoin = connect(key, 1)
    const saved = await match(rejoin, () => true)
    assert.equal(saved.p.name, gear.p.name)
    assert.deepEqual(saved.p.gear, stronger.p.gear)
    assert.deepEqual(saved.p.outfit, worn.p.outfit)
    assert.equal(saved.players[0].auto, false)
  },
)
