/**
 * Minimal analytics receiver for Family Kitchen.
 * Stores round summaries + raw events; serves a tiny HTML dashboard.
 *
 *   npm run analytics
 *   → http://127.0.0.1:8787/
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.ANALYTICS_PORT || 8787)
const DATA_DIR = path.join(__dirname, 'data')
const ROUNDS_FILE = path.join(DATA_DIR, 'rounds.jsonl')
const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl')
const MAX_MEMORY = 200

/** @type {unknown[]} */
const rounds = []
/** @type {unknown[]} */
const events = []

fs.mkdirSync(DATA_DIR, { recursive: true })
loadJsonl(ROUNDS_FILE, rounds)
loadJsonl(EVENTS_FILE, events)

function loadJsonl(file, into) {
  if (!fs.existsSync(file)) return
  const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
  for (const line of lines.slice(-MAX_MEMORY)) {
    try {
      into.push(JSON.parse(line))
    } catch {
      /* skip bad line */
    }
  }
}

function appendJsonl(file, row) {
  fs.appendFileSync(file, `${JSON.stringify(row)}\n`, 'utf8')
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (!raw) return resolve(null)
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function json(res, status, body) {
  cors(res)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function htmlDashboard() {
  const recent = [...rounds].reverse().slice(0, 40)
  const cards = recent
    .map((r) => {
      const snap = r.snap ?? r
      const outcome = snap.outcome ?? '?'
      const highlights = (snap.highlights ?? [])
        .map((h) => `<li><strong>${esc(h.label)}</strong> ${esc(h.value)}</li>`)
        .join('')
      const cats = (snap.categories ?? [])
        .map((c) => {
          const rows = (c.rows ?? [])
            .map((row) => `<tr><td>${esc(row.label)}</td><td>${esc(row.value)}</td></tr>`)
            .join('')
          return `<details><summary>${esc(c.title)}</summary><p class="why">${esc(c.why ?? '')}</p><table>${rows}</table></details>`
        })
        .join('')
      return `<article class="${outcome}">
        <header>
          <span class="badge">${esc(String(outcome))}</span>
          <strong>Round ${esc(String(snap.round ?? '?'))}</strong>
          <time>${esc(new Date(r.receivedAt ?? r.at ?? Date.now()).toLocaleString())}</time>
        </header>
        <ul class="hi">${highlights}</ul>
        ${cats}
        <p class="meta">players ${esc(String(r.players ?? '?'))} · room ${esc(String(r.roomCode ?? '—'))}</p>
      </article>`
    })
    .join('\n')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Family Kitchen Analytics</title>
  <style>
    :root { font-family: "Segoe UI", system-ui, sans-serif; color: #f5ebe0; background: #1a1214; }
    body { margin: 0; padding: 1.25rem; }
    h1 { font-size: 1.4rem; margin: 0 0 0.35rem; }
    .sub { color: #c4a882; margin: 0 0 1.25rem; }
    main { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr)); }
    article { background: #2a1810; border-radius: 14px; padding: 0.9rem 1rem; border: 1px solid rgba(255,255,255,0.08); }
    article.won { border-color: rgba(43,155,184,0.45); }
    article.lost { border-color: rgba(240,138,138,0.45); }
    header { display: flex; flex-wrap: wrap; gap: 0.4rem 0.75rem; align-items: baseline; margin-bottom: 0.5rem; }
    .badge { text-transform: uppercase; font-size: 0.7rem; letter-spacing: 0.08em; font-weight: 700; padding: 0.15rem 0.45rem; border-radius: 999px; background: #444; }
    .won .badge { background: #0e5f74; }
    .lost .badge { background: #a84848; }
    time { font-size: 0.75rem; color: #c4a882; margin-left: auto; }
    .hi { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.35rem 0.75rem; font-size: 0.85rem; }
    details { margin-top: 0.55rem; font-size: 0.82rem; }
    summary { cursor: pointer; font-weight: 600; }
    .why { color: #c4a882; margin: 0.35rem 0; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 0.2rem 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
    td:last-child { text-align: right; font-variant-numeric: tabular-nums; }
    .meta { margin: 0.65rem 0 0; font-size: 0.72rem; color: #8a7360; }
    .empty { color: #c4a882; }
  </style>
</head>
<body>
  <h1>Family Kitchen Analytics</h1>
  <p class="sub">${rounds.length} rounds stored · POST /round · POST /event · GET /rounds</p>
  <main>
    ${cards || '<p class="empty">No rounds yet. Play a match with the analytics server running.</p>'}
  </main>
</body>
</html>`
}

function esc(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const route = url.pathname.replace(/\/+$/, '') || '/'

  if (req.method === 'OPTIONS') {
    cors(res)
    res.writeHead(204)
    res.end()
    return
  }

  try {
    if (req.method === 'GET' && (route === '/' || route === '/dashboard')) {
      cors(res)
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(htmlDashboard())
      return
    }

    if (req.method === 'GET' && route === '/rounds') {
      json(res, 200, { rounds: [...rounds].reverse().slice(0, 100) })
      return
    }

    if (req.method === 'GET' && route === '/events') {
      json(res, 200, { events: [...events].reverse().slice(0, 200) })
      return
    }

    if (req.method === 'POST' && route === '/round') {
      const body = await readBody(req)
      if (!body || typeof body !== 'object') {
        json(res, 400, { ok: false, error: 'Expected JSON body' })
        return
      }
      const row = {
        ...body,
        receivedAt: Date.now(),
      }
      rounds.push(row)
      if (rounds.length > MAX_MEMORY) rounds.splice(0, rounds.length - MAX_MEMORY)
      appendJsonl(ROUNDS_FILE, row)
      console.log(
        `[analytics] round ${row.snap?.round ?? '?'} ${row.snap?.outcome ?? '?'} players=${row.players ?? '?'}`,
      )
      json(res, 201, { ok: true })
      return
    }

    if (req.method === 'POST' && route === '/event') {
      const body = await readBody(req)
      if (!body || typeof body !== 'object') {
        json(res, 400, { ok: false, error: 'Expected JSON body' })
        return
      }
      const row = { ...body, receivedAt: Date.now() }
      events.push(row)
      if (events.length > MAX_MEMORY) events.splice(0, events.length - MAX_MEMORY)
      appendJsonl(EVENTS_FILE, row)
      json(res, 201, { ok: true })
      return
    }

    json(res, 404, { ok: false, error: 'Not found' })
  } catch (err) {
    console.error(err)
    json(res, 500, { ok: false, error: 'Server error' })
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Family Kitchen analytics listening on http://127.0.0.1:${PORT}/`)
})
