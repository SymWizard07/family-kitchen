/**
 * Local match analytics for tuning Family Kitchen.
 * Categories focus on pressure, throughput, cooperation, and clutter.
 */

export type AnalyticsEvent =
  | { type: 'match_start'; at: number; players: number; isHost: boolean }
  | { type: 'round_start'; at: number; round: number; players: number }
  | {
      type: 'round_end'
      at: number
      round: number
      outcome: 'won' | 'lost'
      bar: number
      durationMs: number
    }
  | { type: 'serve'; at: number; seat: number; points: number; recipeId: string }
  | { type: 'plate_lost'; at: number; seat: number; points: number; recipeId: string }
  | { type: 'pass'; at: number; edge: 'left' | 'right' }
  | { type: 'trash'; at: number }
  | { type: 'cook_done'; at: number; ingredient: string; prep: string; device: string }
  | { type: 'spawn_received'; at: number; ingredient: string }
  | { type: 'bar_sample'; at: number; bar: number; round: number }

export type StatRow = { label: string; value: string }

export type AnalyticsCategory = {
  id: string
  title: string
  /** Why this matters when tuning */
  why: string
  rows: StatRow[]
}

export type RoundAnalyticsSnapshot = {
  round: number
  outcome: 'won' | 'lost'
  durationMs: number
  categories: AnalyticsCategory[]
  /** Flat highlights for the round-end card */
  highlights: StatRow[]
}

export type MatchAnalyticsSnapshot = {
  startedAt: number
  players: number
  roundsPlayed: number
  roundsWon: number
  categories: AnalyticsCategory[]
}

const HISTORY_KEY = 'family-kitchen-analytics-history'
const HISTORY_MAX = 30

type SessionState = {
  events: AnalyticsEvent[]
  matchStartedAt: number | null
  players: number
  isHost: boolean
  roundStartedAt: number | null
  currentRound: number
  lastBar: number
  lowBarMs: number
  lastBarSampleAt: number
}

const session: SessionState = {
  events: [],
  matchStartedAt: null,
  players: 0,
  isHost: false,
  roundStartedAt: null,
  currentRound: 0,
  lastBar: 0.5,
  lowBarMs: 0,
  lastBarSampleAt: 0,
}

function push(event: AnalyticsEvent): void {
  session.events.push(event)
}

export function analyticsResetMatch(players: number, isHost: boolean): void {
  const at = Date.now()
  session.events = []
  session.matchStartedAt = at
  session.players = players
  session.isHost = isHost
  session.roundStartedAt = null
  session.currentRound = 0
  session.lastBar = 0.5
  session.lowBarMs = 0
  session.lastBarSampleAt = at
  push({ type: 'match_start', at, players, isHost })
}

export function analyticsRoundStart(round: number, players: number): void {
  const at = Date.now()
  session.roundStartedAt = at
  session.currentRound = round
  session.players = players
  session.lastBar = 0.5
  session.lowBarMs = 0
  session.lastBarSampleAt = at
  push({ type: 'round_start', at, round, players })
}

export function analyticsBarSample(bar: number, round: number): void {
  const at = Date.now()
  const prevAt = session.lastBarSampleAt || at
  const dt = Math.max(0, at - prevAt)
  // Count time spent in the danger zone
  if (session.lastBar < 0.25) session.lowBarMs += dt
  session.lastBar = bar
  session.lastBarSampleAt = at
  // Sparse samples only (callers already throttle)
  push({ type: 'bar_sample', at, bar, round })
}

export function analyticsServe(
  seat: number,
  points: number,
  recipeId: string,
): void {
  push({ type: 'serve', at: Date.now(), seat, points, recipeId })
}

export function analyticsPlateLost(
  seat: number,
  points: number,
  recipeId: string,
): void {
  push({ type: 'plate_lost', at: Date.now(), seat, points, recipeId })
}

export function analyticsPass(edge: 'left' | 'right'): void {
  push({ type: 'pass', at: Date.now(), edge })
}

export function analyticsTrash(): void {
  push({ type: 'trash', at: Date.now() })
}

export function analyticsCookDone(
  ingredient: string,
  prep: string,
  device: string,
): void {
  push({ type: 'cook_done', at: Date.now(), ingredient, prep, device })
}

export function analyticsSpawnReceived(ingredient: string): void {
  push({ type: 'spawn_received', at: Date.now(), ingredient })
}

export function analyticsRoundEnd(
  round: number,
  outcome: 'won' | 'lost',
  bar: number,
): RoundAnalyticsSnapshot {
  const at = Date.now()
  const durationMs = Math.max(0, at - (session.roundStartedAt ?? at))
  // Flush final low-bar window
  if (session.lastBar < 0.25 && session.lastBarSampleAt) {
    session.lowBarMs += Math.max(0, at - session.lastBarSampleAt)
  }
  push({ type: 'round_end', at, round, outcome, bar, durationMs })

  const snap = buildRoundSnapshot(round, outcome, durationMs)
  persistRound(snap)
  return snap
}

function eventsForRound(round: number): AnalyticsEvent[] {
  let start = -1
  let end = session.events.length
  for (let i = 0; i < session.events.length; i++) {
    const e = session.events[i]!
    if (e.type === 'round_start' && e.round === round) start = i
    if (e.type === 'round_end' && e.round === round) {
      end = i + 1
      break
    }
  }
  if (start < 0) return []
  return session.events.slice(start, end)
}

function fmtSec(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`
}

function fmtRate(count: number, durationMs: number): string {
  if (durationMs <= 0) return '0/min'
  const perMin = (count / durationMs) * 60_000
  return `${perMin.toFixed(1)}/min`
}

function buildRoundSnapshot(
  round: number,
  outcome: 'won' | 'lost',
  durationMs: number,
): RoundAnalyticsSnapshot {
  const ev = eventsForRound(round)
  const serves = ev.filter((e) => e.type === 'serve') as Extract<
    AnalyticsEvent,
    { type: 'serve' }
  >[]
  const losses = ev.filter((e) => e.type === 'plate_lost') as Extract<
    AnalyticsEvent,
    { type: 'plate_lost' }
  >[]
  const passes = ev.filter((e) => e.type === 'pass') as Extract<
    AnalyticsEvent,
    { type: 'pass' }
  >[]
  const trash = ev.filter((e) => e.type === 'trash').length
  const cooks = ev.filter((e) => e.type === 'cook_done').length
  const spawns = ev.filter((e) => e.type === 'spawn_received').length
  const servePoints = serves.reduce((a, e) => a + e.points, 0)
  const lossPoints = losses.reduce((a, e) => a + e.points, 0)
  const left = passes.filter((e) => e.edge === 'left').length
  const right = passes.filter((e) => e.edge === 'right').length

  const bars = ev
    .filter((e) => e.type === 'bar_sample')
    .map((e) => (e as Extract<AnalyticsEvent, { type: 'bar_sample' }>).bar)
  const avgBar =
    bars.length > 0 ? bars.reduce((a, b) => a + b, 0) / bars.length : session.lastBar
  const minBar = bars.length > 0 ? Math.min(...bars, session.lastBar) : session.lastBar

  const categories: AnalyticsCategory[] = [
    {
      id: 'outcome',
      title: 'Outcome',
      why: 'Did the round feel fair in length and difficulty?',
      rows: [
        { label: 'Result', value: outcome === 'won' ? 'Cleared' : 'Collapsed' },
        { label: 'Duration', value: fmtSec(durationMs) },
        { label: 'Players', value: String(session.players) },
      ],
    },
    {
      id: 'pressure',
      title: 'Kitchen pressure',
      why: 'Bar pacing — too comfy or constantly on fire?',
      rows: [
        { label: 'Avg bar', value: `${Math.round(avgBar * 100)}%` },
        { label: 'Lowest bar', value: `${Math.round(minBar * 100)}%` },
        { label: 'Time in danger (<25%)', value: fmtSec(session.lowBarMs) },
      ],
    },
    {
      id: 'throughput',
      title: 'Serving throughput',
      why: 'Are tickets finishing fast enough vs. plate timers?',
      rows: [
        { label: 'Serves', value: String(serves.length) },
        { label: 'Serve points', value: String(servePoints) },
        { label: 'Serve rate', value: fmtRate(serves.length, durationMs) },
        {
          label: 'Avg plate size',
          value:
            serves.length > 0
              ? (servePoints / serves.length).toFixed(1)
              : '—',
        },
      ],
    },
    {
      id: 'failures',
      title: 'Plate failures',
      why: 'Timer / clutter stress — should plate TTL change?',
      rows: [
        { label: 'Plates lost', value: String(losses.length) },
        { label: 'Points drained', value: String(lossPoints) },
        {
          label: 'Loss : serve ratio',
          value:
            serves.length > 0
              ? (losses.length / serves.length).toFixed(2)
              : losses.length > 0
                ? '∞'
                : '0',
        },
      ],
    },
    {
      id: 'passing',
      title: 'Passing',
      why: 'Co-op engagement — misdelivery working?',
      rows: [
        { label: 'Passes sent', value: String(passes.length) },
        { label: 'Left / right', value: `${left} / ${right}` },
        { label: 'Pass rate', value: fmtRate(passes.length, durationMs) },
      ],
    },
    {
      id: 'station',
      title: 'Station activity',
      why: 'Prep vs. dispose — cookware load and clutter relief',
      rows: [
        { label: 'Spawns received', value: String(spawns) },
        { label: 'Cooks finished', value: String(cooks) },
        { label: 'Trashed', value: String(trash) },
        {
          label: 'Trash per spawn',
          value: spawns > 0 ? (trash / spawns).toFixed(2) : '—',
        },
      ],
    },
  ]

  const highlights: StatRow[] = [
    { label: 'Time', value: fmtSec(durationMs) },
    { label: 'Serves', value: String(serves.length) },
    { label: 'Passes', value: String(passes.length) },
    { label: 'Lost', value: String(losses.length) },
    { label: 'Trash', value: String(trash) },
  ]

  return { round, outcome, durationMs, categories, highlights }
}

export function getLatestRoundAnalytics(): RoundAnalyticsSnapshot | null {
  for (let i = session.events.length - 1; i >= 0; i--) {
    const e = session.events[i]
    if (e?.type === 'round_end') {
      return buildRoundSnapshot(e.round, e.outcome, e.durationMs)
    }
  }
  return null
}

export function getMatchAnalytics(): MatchAnalyticsSnapshot | null {
  if (!session.matchStartedAt) return null
  const ends = session.events.filter((e) => e.type === 'round_end') as Extract<
    AnalyticsEvent,
    { type: 'round_end' }
  >[]
  const serves = session.events.filter((e) => e.type === 'serve').length
  const passes = session.events.filter((e) => e.type === 'pass').length
  const losses = session.events.filter((e) => e.type === 'plate_lost').length
  const trash = session.events.filter((e) => e.type === 'trash').length
  const cooks = session.events.filter((e) => e.type === 'cook_done').length
  const durationMs = Date.now() - session.matchStartedAt

  return {
    startedAt: session.matchStartedAt,
    players: session.players,
    roundsPlayed: ends.length,
    roundsWon: ends.filter((e) => e.outcome === 'won').length,
    categories: [
      {
        id: 'match',
        title: 'Match',
        why: 'Overall run health across rounds',
        rows: [
          { label: 'Players', value: String(session.players) },
          { label: 'Rounds', value: String(ends.length) },
          {
            label: 'Cleared',
            value: String(ends.filter((e) => e.outcome === 'won').length),
          },
          { label: 'Match time', value: fmtSec(durationMs) },
        ],
      },
      {
        id: 'totals',
        title: 'Totals',
        why: 'Aggregate engagement this run',
        rows: [
          { label: 'Serves', value: String(serves) },
          { label: 'Passes', value: String(passes) },
          { label: 'Plates lost', value: String(losses) },
          { label: 'Cooks / trash', value: `${cooks} / ${trash}` },
        ],
      },
    ],
  }
}

function analyticsEndpoint(path: string): string {
  const base =
    (import.meta.env.VITE_ANALYTICS_URL as string | undefined)?.replace(/\/$/, '') ||
    `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}api/analytics`
  return `${base.replace(/\/$/, '')}${path}`
}

function postJson(path: string, body: unknown): void {
  const url = analyticsEndpoint(path)
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {
      /* server optional while iterating */
    })
  } catch {
    /* ignore */
  }
}

export type AnalyticsRoundPayload = {
  at: number
  players: number
  isHost: boolean
  roomCode?: string
  guestId?: string
  snap: RoundAnalyticsSnapshot
}

/** Extra context attached when posting a finished round to the analytics server. */
let postContext: { roomCode?: string; guestId?: string } = {}

export function analyticsSetPostContext(ctx: {
  roomCode?: string
  guestId?: string
}): void {
  postContext = { ...postContext, ...ctx }
}

function persistRound(snap: RoundAnalyticsSnapshot): void {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    const list: Array<{
      at: number
      players: number
      snap: RoundAnalyticsSnapshot
    }> = raw ? (JSON.parse(raw) as typeof list) : []
    list.unshift({
      at: Date.now(),
      players: session.players,
      snap,
    })
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(list.slice(0, HISTORY_MAX)),
    )
  } catch {
    // ignore quota / private mode
  }

  const payload: AnalyticsRoundPayload = {
    at: Date.now(),
    players: session.players,
    isHost: session.isHost,
    roomCode: postContext.roomCode,
    guestId: postContext.guestId,
    snap,
  }
  postJson('/round', payload)
  // eslint-disable-next-line no-console
  console.info('[family-kitchen analytics]', snap)
}

export function getAnalyticsHistory(): Array<{
  at: number
  players: number
  snap: RoundAnalyticsSnapshot
}> {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    return raw ? (JSON.parse(raw) as ReturnType<typeof getAnalyticsHistory>) : []
  } catch {
    return []
  }
}
