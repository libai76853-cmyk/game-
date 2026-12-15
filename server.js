import { corridorMode } from './src/corridor.js'
import { profileStream } from './src/sync.js'
import { touch } from './src/economy.js'
import { validMode } from './src/trials.js'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { createReadStream, statSync, mkdirSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { WebSocketServer } from 'ws'
import { realms, World, cap, away, profile } from './src/world.js'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 3000)
const now = () => Math.floor(Date.now() / 1000)
mkdirSync('data', { recursive: true })
const db = new DatabaseSync(process.env.GAME_DB || 'data/game.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS accounts (token TEXT PRIMARY KEY, data TEXT)')
const read = db.prepare('SELECT data FROM accounts WHERE token=?')
const write = db.prepare('INSERT OR REPLACE INTO accounts VALUES(?,?)')
const worlds = realms.map(() => new World())
const active = new Map()
const status = () => worlds.map((w) => w.players.size)
const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.js': 'application/javascript',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
}
const http = createServer((req, res) => {
  if (req.url === '/api/realms') {
    res.setHeader('content-type', 'application/json')
    return res.end(JSON.stringify(status()))
  }
  if (dev) return vite.middlewares(req, res)
  const path = req.url.split('?')[0]
  const file = resolve('dist', '.' + (path === '/' ? '/index.html' : path))
  if (
    !file.startsWith(resolve('dist') + '/') ||
    !statSync(file, { throwIfNoEntry: false })?.isFile()
  ) {
    res.writeHead(404)
    return res.end()
  }
  res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream')
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res)
})
const vite = dev
  ? await (
      await import('vite')
    ).createServer({
      server: {
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/*.sqlite*'] },
        middlewareMode: true,
        hmr: { server: http },
      },
    })
  : null
const ws = new WebSocketServer({ noServer: true, maxPayload: 1024 })
http.on('upgrade', (req, socket, head) => {
  if (req.url !== '/game') {
    if (!dev) socket.destroy()
    return
  }
  ws.handleUpgrade(req, socket, head, (c) => ws.emit('connection', c))
})
let id = 0
let guest = db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n
function save(client) {
  const p = client.hero.p
  p.last = now()
  write.run(client.token, JSON.stringify(p))
}
function detach(c) {
  c.world.remove(c.hero.id)
  if (!c.world.mode && !c.world.players.size) worlds[c.realm] = new World()
}
function leave(c) {
  if (!c.hero) return
  save(c)
  active.delete(c.token)
  detach(c)
  c.hero = null
}
ws.on('connection', (c) => {
  c.alive = true
  c.on('pong', () => (c.alive = true))
  c.on('error', () => c.terminate())
  c.on('close', () => leave(c))
  let time = Date.now(),
    count = 0
  c.on('message', (data) => {
    if (Date.now() - time >= 1000) {
      time = Date.now()
      count = 0
    }
    if (++count > 100) return c.close(1008)
    if (c.readyState !== 1) return
    let msg
    try {
      msg = JSON.parse(data)
    } catch {
      return
    }
    if (!msg || typeof msg.t !== 'string') return
    if (!c.hero) {
      if (
        msg.t !== 'join' ||
        typeof msg.token !== 'string' ||
        !/^[-a-f0-9]{36}$/.test(msg.token) ||
        !Number.isInteger(msg.realm) ||
        !worlds[msg.realm]
      )
        return c.close(1008)
      c.compact = msg.compact === true
      c.changed = profileStream()
      c.realm = msg.realm
      c.world = worlds[msg.realm]
      c.token = createHash('sha256').update(msg.token).digest('hex')
      if (active.has(c.token)) return c.close(4001, 'duplicate')
      if (c.world.players.size >= cap) return c.close(4002, 'full')
      const row = read.get(c.token)
      const p = row ? JSON.parse(row.data) : profile('夜行者' + String(++guest).padStart(3, '0'))
      const income = away(p, now())
      c.hero = c.world.add(++id, p)
      active.set(c.token, c)
      save(c)
      c.send(JSON.stringify({ welcome: c.hero.id, income }))
    } else {
      if (msg.t === 'travel' && validMode(msg.i)) {
        if (!msg.i && !c.world.mode) return
        if (!msg.i && worlds[c.realm].players.size >= cap) {
          c.send(JSON.stringify({ note: '圣坛已满，请稍后再试' }))
          return
        }
        if (msg.i === corridorMode && c.world.mode === corridorMode && !c.world.trial.result) return
        const next = msg.i ? new World(msg.i) : worlds[c.realm]
        const hero = next.add(c.hero.id, c.hero.p, msg.auto, now())
        if (!hero) {
          c.send(JSON.stringify({ note: '本周回廊挑战次数已用完' }))
          return
        }
        detach(c)
        c.world = next
        c.hero = hero
        save(c)
        c.changed = profileStream()
        return
      }
      const note = c.world.input(c.hero, msg, now())
      if (note) {
        save(c)
        c.send(JSON.stringify({ note }))
      }
    }
  })
})
let step = 0
setInterval(() => {
  step++
  for (const w of new Set(Array.from(active.values(), (c) => c.world))) {
    if (!w.players.size) continue
    const time = Date.now() / 1000
    if (step % 20 === 0) for (const hero of w.players.values()) touch(hero.p, time)
    w.tick(0.05, time)
    if (step % 2) continue
    const frame = w.snapshot()
    for (const c of active.values()) {
      if (c.world !== w) continue
      if (
        frame.events.some(
          (e) => e.type === 'finish' || e.type === 'checkpoint' || (e.id === c.hero.id && e.drop),
        )
      )
        save(c)
      // Don't advance the cache when skipping a frame under backpressure.
      if (c.readyState !== 1 || c.bufferedAmount >= 65536) continue
      const p = c.compact ? c.changed(c.hero.p) : c.hero.p
      c.send(JSON.stringify({ ...frame, p, now: now() }))
    }
  }
  if (step % 200 === 0) for (const c of active.values()) save(c)
  if (step % 300 === 0)
    for (const c of ws.clients) {
      if (!c.hero || !c.alive) {
        c.terminate()
        continue
      }
      c.alive = false
      c.ping()
    }
}, 50)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    for (const c of active.values()) save(c)
    db.close()
    process.exit()
  })
http.listen(port, '0.0.0.0', () => console.log('永夜神谕 · ' + http.address().port))
