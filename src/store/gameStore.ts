import { create } from 'zustand'
import {
  analyticsBarSample,
  analyticsPass,
  analyticsPlateLost,
  analyticsResetMatch,
  analyticsRoundEnd,
  analyticsRoundStart,
  analyticsServe,
  analyticsSetPostContext,
  analyticsSpawnReceived,
  type RoundAnalyticsSnapshot,
} from '../game/analytics'
import { HostRoundController } from '../game/hostRound'
import { playSfx, stopTick } from '../game/sounds'
import type {
  CookwareKind,
  IngredientId,
  LobbyPayload,
  LobbyPhase,
  PassPayload,
  PresencePayload,
  RoundSnapshot,
  Screen,
  ServePayload,
} from '../game/types'
import {
  getConnectedPeerCount,
  getSelfId,
  joinNamedRoom,
  leaveRoom,
  publishLobby,
  publishPass,
  publishPresence,
  publishRound,
  publishServe,
  SecureContextError,
} from '../net/trysteroRoom'
import {
  getOrCreateGuestId,
  resolveDisplayNickname,
  setStoredNickname,
} from '../utils/identity'
import { assignUniqueTokens, generateRoomCode } from '../utils/joinCode'
import {
  getRoomFromUrl,
  getRoleFromUrl,
  normalizeRoomCode,
} from '../utils/roomUrl'

const MAX_PLAYERS = 8

export type SeatPlayer = {
  peerId: string
  nickname: string
  ready: boolean
  seat: number
  token: IngredientId
}

type GameStore = {
  screen: Screen
  nickname: string
  guestId: string
  status: string
  lobbyError: string
  peerCount: number
  roomCode: string
  isHost: boolean
  isLocal: boolean
  /** Test mode: bar decay / auto-spawns / plate expiry frozen */
  debugTimersPaused: boolean
  /** Test mode: collision hull overlay on the station canvas */
  debugOverlay: boolean
  mySeat: number | null
  seats: SeatPlayer[]
  /** Clockwise peerIds chosen by the host during seating. */
  seatingOrder: string[]
  round: RoundSnapshot | null
  roundEndMessage: string
  /** Stats for the round that just ended (shown on round-end UI). */
  roundAnalytics: RoundAnalyticsSnapshot | null
  pendingPass: PassPayload | null
  pendingSpawns: RoundSnapshot['spawns']
  consumePass: () => PassPayload | null
  consumeSpawnsForSeat: (seat: number) => RoundSnapshot['spawns']
  setNickname: (n: string) => void
  openJoinScreen: () => void
  connectAsHost: (code?: string) => Promise<void>
  connectAsGuest: (code: string) => Promise<void>
  startLocalPractice: () => void
  toggleReady: () => void
  beginSeating: () => void
  pickSeatToken: (token: IngredientId) => void
  clearSeating: () => void
  confirmSeating: () => void
  startGame: () => void
  leaveToLobby: () => Promise<void>
  sendPass: (payload: PassPayload) => void
  sendServe: (points: number, recipeId: string) => void
  sendPlateLost: (points: number, recipeId: string) => void
  /** Test mode only — instantly win the current round. */
  cheatCompleteRound: () => void
  debugToggleTimers: () => boolean
  debugToggleOverlay: () => boolean
  debugSetCookware: (device: CookwareKind) => void
  continueAfterRound: () => void
  autoConnectFromUrl: () => Promise<void>
}

let hostController: HostRoundController | null = null
let hostTickTimer: number | null = null
let peerPresence = new Map<string, PresencePayload>()

/** Match Trystero handshake budget — internet NAT often exceeds a few seconds. */
const HOST_WAIT_MS = 30_000
const HOST_WAIT_PEER_EXTEND_MS = 20_000
const JOIN_RETRY_SETTLE_MS = 100

let hostLobbyWaiter: {
  resolve: (found: boolean) => void
  timer: number
} | null = null
/** One handshake-timeout rejoin per guest attempt (battle-standard pattern). */
let joinRetryRoom: string | null = null

function clearHostLobbyWaiter(found: boolean): void {
  if (!hostLobbyWaiter) return
  window.clearTimeout(hostLobbyWaiter.timer)
  const { resolve } = hostLobbyWaiter
  hostLobbyWaiter = null
  resolve(found)
}

function armHostLobbyTimer(timeoutMs: number): void {
  if (!hostLobbyWaiter) return
  window.clearTimeout(hostLobbyWaiter.timer)
  hostLobbyWaiter.timer = window.setTimeout(
    () => clearHostLobbyWaiter(false),
    timeoutMs,
  )
}

/** Peer WebRTC came up — give the host lobby reply more time to land. */
function extendHostLobbyWait(timeoutMs = HOST_WAIT_PEER_EXTEND_MS): void {
  if (!hostLobbyWaiter) return
  armHostLobbyTimer(timeoutMs)
}

function waitForHostLobby(timeoutMs = HOST_WAIT_MS): Promise<boolean> {
  clearHostLobbyWaiter(false)
  return new Promise((resolve) => {
    hostLobbyWaiter = {
      resolve,
      timer: window.setTimeout(() => clearHostLobbyWaiter(false), timeoutMs),
    }
  })
}

function stopHostTick(): void {
  if (hostTickTimer != null) {
    window.clearInterval(hostTickTimer)
    hostTickTimer = null
  }
}

function startHostTick(get: () => GameStore, set: (p: Partial<GameStore>) => void): void {
  stopHostTick()
  hostTickTimer = window.setInterval(() => {
    if (!hostController) return
    const snap = hostController.tick(performance.now())
    if (snap) {
      if (!get().isLocal) publishRound(snap)
      applyRoundLocal(snap, get, set)
    }
  }, 50)
}

function sameTicketIds(
  a: RoundSnapshot['tickets'],
  b: RoundSnapshot['tickets'],
): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!
    const y = b[i]!
    if (
      x.seat !== y.seat ||
      x.recipeId !== y.recipeId ||
      x.issuedAt !== y.issuedAt
    ) {
      return false
    }
  }
  return true
}

function sameCookware(
  a: RoundSnapshot['cookware'],
  b: RoundSnapshot['cookware'],
): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.seat !== b[i]!.seat || a[i]!.device !== b[i]!.device) return false
  }
  return true
}

function applyRoundLocal(
  snap: RoundSnapshot,
  get: () => GameStore,
  set: (p: Partial<GameStore>) => void,
): void {
  const prev = get().round
  const newSpawns = snap.spawns.length
    ? [...(get().pendingSpawns ?? []), ...snap.spawns]
    : get().pendingSpawns

  if (snap.outcome === 'won' || snap.outcome === 'lost') {
    stopHostTick()
    stopTick()
    if (snap.outcome === 'won') playSfx('round-win')
    const roundAnalytics = analyticsRoundEnd(snap.round, snap.outcome, snap.bar)
    set({
      round: snap,
      pendingSpawns: newSpawns,
      screen: 'roundEnd',
      roundEndMessage:
        snap.outcome === 'won'
          ? `Round ${snap.round} cleared!`
          : `Kitchen collapsed on round ${snap.round}.`,
      roundAnalytics,
    })
    return
  }

  // Bar / spawn-only ticks: keep stable ticket object refs so StationCanvas doesn't remount work
  if (
    prev &&
    prev.round === snap.round &&
    prev.outcome === snap.outcome &&
    sameTicketIds(prev.tickets, snap.tickets) &&
    sameCookware(prev.cookware, snap.cookware)
  ) {
    if (prev.bar === snap.bar && newSpawns === get().pendingSpawns) return
    analyticsBarSample(snap.bar, snap.round)
    set({
      round: {
        ...prev,
        seq: snap.seq,
        bar: snap.bar,
        spawns: [],
      },
      pendingSpawns: newSpawns,
      screen: 'playing',
      roundEndMessage: '',
    })
    return
  }

  // New round (or first enter playing) — start bell
  if (!prev || prev.round !== snap.round || prev.outcome !== 'playing') {
    playSfx('bell')
    analyticsRoundStart(snap.round, snap.playerCount)
  }

  set({
    round: {
      ...snap,
      spawns: [],
    },
    pendingSpawns: newSpawns,
    screen: 'playing',
    roundEndMessage: '',
    roundAnalytics: null,
  })
}

function lobbyPhaseFromScreen(screen: Screen): LobbyPhase {
  if (screen === 'seating') return 'seating'
  if (screen === 'playing' || screen === 'roundEnd') return 'playing'
  return 'waiting'
}

function buildLobby(get: () => GameStore): LobbyPayload {
  const screen = get().screen
  return {
    hostPeerId: getSelfId(),
    seats: get().seats.map((s) => ({
      peerId: s.peerId,
      nickname: s.nickname,
      ready: s.ready,
      seat: s.seat,
      token: s.token,
    })),
    started: screen === 'playing' || screen === 'roundEnd',
    phase: lobbyPhaseFromScreen(screen),
    seatingOrder: get().seatingOrder,
  }
}

function rebuildSeatsFromPresence(
  get: () => GameStore,
  set: (p: Partial<GameStore>) => void,
  selfReady: boolean,
): void {
  // Don't reshuffle seats once the host is seating or the round is live.
  const screen = get().screen
  if (screen === 'seating' || screen === 'playing' || screen === 'roundEnd') {
    return
  }

  const selfId = getSelfId()
  const nick = resolveDisplayNickname(get().nickname)
  const entries: Array<{ peerId: string; nickname: string; ready: boolean }> = [
    { peerId: selfId, nickname: nick, ready: selfReady },
  ]
  for (const [peerId, p] of peerPresence) {
    if (peerId === selfId) continue
    entries.push({
      peerId,
      nickname: p.nickname || 'Chef',
      ready: p.ready,
    })
  }
  // Stable provisional order by peerId until the host seats the table.
  entries.sort((a, b) => a.peerId.localeCompare(b.peerId))
  const limited = entries.slice(0, MAX_PLAYERS)

  const previousTokens = new Map<string, IngredientId>()
  for (const s of get().seats) previousTokens.set(s.peerId, s.token)
  for (const [peerId, p] of peerPresence) {
    if (p.token) previousTokens.set(peerId, p.token)
  }

  const tokens = assignUniqueTokens(
    limited.map((e) => e.peerId),
    previousTokens,
  )

  const seats: SeatPlayer[] = limited.map((e, i) => ({
    ...e,
    seat: i,
    token: tokens.get(e.peerId)!,
  }))
  const me = seats.find((s) => s.peerId === selfId)
  set({ seats, mySeat: me?.seat ?? null })
}

export const useGameStore = create<GameStore>((set, get) => ({
  screen: 'lobby',
  nickname: '',
  guestId: '',
  status: '',
  lobbyError: '',
  peerCount: 0,
  roomCode: '',
  isHost: false,
  isLocal: false,
  debugTimersPaused: false,
  debugOverlay: true,
  mySeat: null,
  seats: [],
  seatingOrder: [],
  round: null,
  roundEndMessage: '',
  roundAnalytics: null,
  pendingPass: null,
  pendingSpawns: [],

  consumePass: () => {
    const p = get().pendingPass
    set({ pendingPass: null })
    return p
  },

  consumeSpawnsForSeat: (seat) => {
    const mine = get().pendingSpawns.filter((s) => s.seat === seat)
    const rest = get().pendingSpawns.filter((s) => s.seat !== seat)
    for (const s of mine) analyticsSpawnReceived(s.ingredient)
    set({ pendingSpawns: rest })
    return mine
  },

  setNickname: (n) => set({ nickname: n }),

  openJoinScreen: () =>
    set({
      screen: 'joining',
      lobbyError: '',
      status: '',
      roomCode: '',
      isHost: false,
      isLocal: false,
    }),

  connectAsHost: async (code) => {
    const roomCode = normalizeRoomCode(code ?? generateRoomCode())
    const guestId = getOrCreateGuestId()
    const nickname = resolveDisplayNickname(get().nickname)
    setStoredNickname(nickname)
    peerPresence = new Map()
    stopHostTick()
    hostController = null

    set({
      guestId,
      nickname,
      roomCode,
      isHost: true,
      isLocal: false,
      screen: 'waiting',
      status: 'Joining room...',
      lobbyError: '',
      peerCount: 0,
      seats: [],
      mySeat: 0,
      round: null,
    })

    try {
      await joinNamedRoom(roomCode, 'host', makeHandlers(get, set))
    } catch (err) {
      const message =
        err instanceof SecureContextError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Could not join room'
      set({
        screen: 'lobby',
        status: '',
        lobbyError: message,
        isHost: false,
        isLocal: false,
        roomCode: '',
      })
      return
    }

    rebuildSeatsFromPresence(get, set, true)
    publishPresence({
      nickname,
      seat: get().mySeat,
      ready: true,
      token: get().seats.find((s) => s.peerId === getSelfId())?.token,
    })
    publishLobby(buildLobby(get))
  },

  connectAsGuest: async (code) => {
    const roomCode = normalizeRoomCode(code)
    if (!roomCode) {
      set({ screen: 'joining', lobbyError: 'Pick six ingredients to join' })
      return
    }
    const guestId = getOrCreateGuestId()
    const nickname = resolveDisplayNickname(get().nickname)
    setStoredNickname(nickname)
    peerPresence = new Map()
    stopHostTick()
    hostController = null
    clearHostLobbyWaiter(false)
    joinRetryRoom = null

    set({
      guestId,
      nickname,
      roomCode,
      isHost: false,
      isLocal: false,
      screen: 'joining',
      status: 'Connecting…',
      lobbyError: '',
      peerCount: 0,
      seats: [],
      mySeat: null,
      round: null,
    })

    // Arm before join so a fast host lobby isn't missed.
    const hostPromise = waitForHostLobby()
    try {
      await joinNamedRoom(roomCode, 'guest', makeHandlers(get, set))
    } catch (err) {
      clearHostLobbyWaiter(false)
      const message =
        err instanceof SecureContextError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Could not join room'
      set({
        screen: 'joining',
        status: '',
        lobbyError: message,
        roomCode: '',
        isLocal: false,
      })
      return
    }

    // Presence helps the host seat us; lobby reply proves a host is in this kitchen.
    publishPresence({ nickname, seat: null, ready: true })
    set({ status: 'Looking for kitchen…' })
    const hostFound = await hostPromise
    if (get().screen !== 'joining') {
      clearHostLobbyWaiter(false)
      return
    }
    if (!hostFound) {
      await leaveRoom()
      set({
        screen: 'joining',
        status: '',
        lobbyError: 'No kitchen found for that code. Check the tickets and try again.',
        roomCode: '',
        isHost: false,
        isLocal: false,
        peerCount: 0,
        seats: [],
        mySeat: null,
        seatingOrder: [],
      })
      return
    }

    set({ screen: 'waiting', status: 'Connected — waiting for host' })
    publishPresence({
      nickname: resolveDisplayNickname(get().nickname),
      seat: get().mySeat,
      ready: true,
      token: get().seats.find((s) => s.peerId === getSelfId())?.token,
    })
  },

  startLocalPractice: () => {
    const guestId = getOrCreateGuestId()
    const nickname = resolveDisplayNickname(get().nickname)
    setStoredNickname(nickname)
    peerPresence = new Map()
    stopHostTick()
    void leaveRoom()

    const seat: SeatPlayer = {
      peerId: 'local-self',
      nickname,
      ready: true,
      seat: 0,
      token: 'tomato',
    }

    analyticsResetMatch(1, true)
    analyticsSetPostContext({ roomCode: 'LOCAL', guestId })

    hostController = new HostRoundController()
    const snap = hostController.start({
      playerCount: 1,
      seats: [0],
    })

    set({
      guestId,
      nickname,
      roomCode: 'LOCAL',
      isHost: true,
      isLocal: true,
      mySeat: 0,
      seats: [seat],
      status: 'Local practice',
      lobbyError: '',
      peerCount: 0,
      pendingPass: null,
      pendingSpawns: [],
      roundAnalytics: null,
    })
    applyRoundLocal(snap, get, set)
    startHostTick(get, set)
  },

  toggleReady: () => {
    const me = get().seats.find((s) => s.peerId === getSelfId())
    const ready = !(me?.ready ?? false)
    const seats = get().seats.map((s) =>
      s.peerId === getSelfId() ? { ...s, ready } : s,
    )
    set({ seats })
    const token = seats.find((s) => s.peerId === getSelfId())?.token
    publishPresence({
      nickname: resolveDisplayNickname(get().nickname),
      seat: get().mySeat,
      ready,
      token,
    })
    if (get().isHost) publishLobby(buildLobby(get))
  },

  beginSeating: () => {
    if (!get().isHost) return
    if (get().seats.length < 2) {
      set({ status: 'Need at least 2 players' })
      return
    }
    const hostId = getSelfId()
    analyticsResetMatch(get().seats.length, true)
    analyticsSetPostContext({
      roomCode: get().roomCode,
      guestId: get().guestId,
    })
    set({
      screen: 'seating',
      seatingOrder: [hostId],
      status: 'Seat the table clockwise',
      roundAnalytics: null,
    })
    publishLobby(buildLobby(get))
  },

  pickSeatToken: (token) => {
    if (!get().isHost || get().screen !== 'seating') return
    const player = get().seats.find((s) => s.token === token)
    if (!player) return
    if (get().seatingOrder.includes(player.peerId)) return
    if (get().seatingOrder.length >= get().seats.length) return
    const seatingOrder = [...get().seatingOrder, player.peerId]
    set({ seatingOrder })
    publishLobby(buildLobby(get))
  },

  clearSeating: () => {
    if (!get().isHost || get().screen !== 'seating') return
    // Host always keeps seat 1; clear only the guests.
    set({ seatingOrder: [getSelfId()] })
    publishLobby(buildLobby(get))
  },

  confirmSeating: () => {
    if (!get().isHost || get().screen !== 'seating') return
    const order = get().seatingOrder
    if (order.length !== get().seats.length) {
      set({ status: 'Assign every chef around the table' })
      return
    }
    const byPeer = new Map(get().seats.map((s) => [s.peerId, s]))
    const seats: SeatPlayer[] = order.map((peerId, i) => {
      const prev = byPeer.get(peerId)!
      return { ...prev, seat: i }
    })
    const me = seats.find((s) => s.peerId === getSelfId())
    set({ seats, mySeat: me?.seat ?? null, seatingOrder: order })
    get().startGame()
  },

  startGame: () => {
    if (!get().isHost) return
    if (get().seats.length < 2) {
      set({ status: 'Need at least 2 players' })
      return
    }
    analyticsSetPostContext({
      roomCode: get().roomCode,
      guestId: get().guestId,
    })
    if (get().round === null) {
      analyticsResetMatch(get().seats.length, true)
    }
    hostController = new HostRoundController()
    const snap = hostController.start({
      playerCount: get().seats.length,
      seats: get().seats.map((s) => s.seat),
    })
    if (!get().isLocal) {
      publishLobby({ ...buildLobby(get), started: true, phase: 'playing' })
      publishRound(snap)
    }
    applyRoundLocal(snap, get, set)
    startHostTick(get, set)
  },

  leaveToLobby: async () => {
    stopHostTick()
    hostController = null
    peerPresence = new Map()
    clearHostLobbyWaiter(false)
    await leaveRoom()
    set({
      screen: 'lobby',
      status: '',
      lobbyError: '',
      peerCount: 0,
      roomCode: '',
      isHost: false,
      isLocal: false,
      mySeat: null,
      seats: [],
      seatingOrder: [],
      round: null,
      roundAnalytics: null,
      pendingPass: null,
      pendingSpawns: [],
    })
  },

  sendPass: (payload) => {
    analyticsPass(payload.fromEdge)
    if (get().isLocal) return
    publishPass(payload)
  },

  sendServe: (points, recipeId) => {
    const seat = get().mySeat ?? 0
    const payload: ServePayload = { points, recipeId, seat }
    if (get().isHost || get().isLocal) {
      handleServeAsHost(payload, get, set)
    } else {
      // Guest: log locally; host also logs when applying
      analyticsServe(seat, points, recipeId)
      publishServe(payload)
    }
  },

  sendPlateLost: (points, recipeId) => {
    const seat = get().mySeat ?? 0
    const payload: ServePayload = { points, recipeId, seat, failed: true }
    if (get().isHost || get().isLocal) {
      handleServeAsHost(payload, get, set)
    } else {
      analyticsPlateLost(seat, points, recipeId)
      publishServe(payload)
    }
  },

  cheatCompleteRound: () => {
    if (!get().isLocal || !hostController) return
    if (get().round?.outcome !== 'playing') return
    const snap = hostController.forceWin()
    applyRoundLocal(snap, get, set)
  },

  debugToggleTimers: () => {
    if (!get().isLocal || !hostController) return get().debugTimersPaused
    hostController.timersPaused = !hostController.timersPaused
    const paused = hostController.timersPaused
    set({ debugTimersPaused: paused })
    return paused
  },

  debugToggleOverlay: () => {
    if (!get().isLocal) return get().debugOverlay
    const next = !get().debugOverlay
    set({ debugOverlay: next })
    return next
  },

  debugSetCookware: (device) => {
    if (!get().isLocal) return
    const round = get().round
    const seat = get().mySeat
    if (!round || seat == null) return
    const cookware = round.cookware.map((c) =>
      c.seat === seat ? { ...c, device } : c,
    )
    // Ensure seat has an entry
    if (!cookware.some((c) => c.seat === seat)) {
      cookware.push({ seat, device })
    }
    set({ round: { ...round, cookware } })
  },

  continueAfterRound: () => {
    if (!get().isHost || !hostController) return
    const snap = get().round
    if (!snap) return
    if (snap.outcome === 'won') {
      const next = hostController.advanceAfterWin()
      if (!get().isLocal) publishRound(next)
      applyRoundLocal(next, get, set)
      startHostTick(get, set)
      return
    }
    // Loss — retry in place with the same seats (no lobby / reseat).
    const next = hostController.retryAfterLoss()
    if (!get().isLocal) {
      publishLobby({ ...buildLobby(get), started: true, phase: 'playing' })
      publishRound(next)
    }
    applyRoundLocal(next, get, set)
    startHostTick(get, set)
  },

  autoConnectFromUrl: async () => {
    const room = getRoomFromUrl()
    if (!room) return
    const role = getRoleFromUrl()
    if (role === 'host') await get().connectAsHost(room)
    else await get().connectAsGuest(room)
  },
}))

function handleServeAsHost(
  payload: ServePayload,
  get: () => GameStore,
  set: (p: Partial<GameStore>) => void,
): void {
  if (!hostController) return
  if (payload.failed) {
    analyticsPlateLost(payload.seat, payload.points, payload.recipeId)
  } else {
    analyticsServe(payload.seat, payload.points, payload.recipeId)
  }
  let snap = payload.failed
    ? hostController.applyPlateLost(payload.points)
    : hostController.applyServe(payload.points)
  if (snap.outcome === 'playing') {
    snap = hostController.replaceTicket(payload.seat)
  }
  if (!get().isLocal) publishRound(snap)
  applyRoundLocal(snap, get, set)
  if (snap.outcome === 'playing') startHostTick(get, set)
}

function makeHandlers(
  get: () => GameStore,
  set: (p: Partial<GameStore>) => void,
) {
  return {
    onStatus: (status: string) =>
      set({ status, peerCount: getConnectedPeerCount() }),
    onJoinError: (_peerId: string, error: string) => {
      set({ status: error, peerCount: getConnectedPeerCount() })
      // battle-standard: one rejoin after handshake timeout (common on internet NAT)
      const roomCode = get().roomCode
      if (
        !error.includes('handshake timed out') ||
        !roomCode ||
        get().isHost ||
        get().isLocal ||
        joinRetryRoom === roomCode
      ) {
        return
      }
      joinRetryRoom = roomCode
      void (async () => {
        try {
          await leaveRoom()
          await new Promise((r) => window.setTimeout(r, JOIN_RETRY_SETTLE_MS))
          if (get().roomCode !== roomCode || get().screen !== 'joining') return
          if (!hostLobbyWaiter) return
          set({ status: 'Reconnecting…' })
          extendHostLobbyWait(HOST_WAIT_MS)
          await joinNamedRoom(roomCode, 'guest', makeHandlers(get, set))
          publishPresence({
            nickname: resolveDisplayNickname(get().nickname),
            seat: get().mySeat,
            ready: true,
            token: get().seats.find((s) => s.peerId === getSelfId())?.token,
          })
        } catch {
          // Leave status as the handshake error; waiter may still time out.
        }
      })()
    },
    onPeerJoin: (peerId: string) => {
      set({ peerCount: getConnectedPeerCount() })
      if (get().isHost) {
        const selfToken = get().seats.find((s) => s.peerId === getSelfId())?.token
        publishPresence(
          {
            nickname: resolveDisplayNickname(get().nickname),
            seat: get().mySeat,
            ready: get().seats.find((s) => s.peerId === getSelfId())?.ready ?? false,
            token: selfToken,
          },
          peerId,
        )
        // Seat from peer join alone so guest appears even before presence lands
        if (!peerPresence.has(peerId)) {
          peerPresence.set(peerId, {
            nickname: 'Chef',
            seat: null,
            ready: false,
          })
        }
        rebuildSeatsFromPresence(
          get,
          set,
          get().seats.find((s) => s.peerId === getSelfId())?.ready ?? false,
        )
        publishLobby(buildLobby(get))
        // Lobby again after a beat once presence/actions are warm
        window.setTimeout(() => {
          if (!get().isHost) return
          publishLobby(buildLobby(get))
        }, 400)
        // And again after ICE settles — crucial over the public internet
        window.setTimeout(() => {
          if (!get().isHost) return
          publishLobby(buildLobby(get))
        }, 1500)
        if (get().round && get().screen === 'playing') {
          publishRound(get().round!, peerId)
        }
      } else {
        if (get().screen === 'joining') {
          set({ status: 'Kitchen found — confirming…' })
          extendHostLobbyWait()
        }
        publishPresence({
          nickname: resolveDisplayNickname(get().nickname),
          seat: get().mySeat,
          ready: get().seats.find((s) => s.peerId === getSelfId())?.ready ?? false,
          token: get().seats.find((s) => s.peerId === getSelfId())?.token,
        })
      }
    },
    onPeerLeave: (peerId: string) => {
      peerPresence.delete(peerId)
      set({ peerCount: getConnectedPeerCount() })
      if (get().isHost) {
        rebuildSeatsFromPresence(
          get,
          set,
          get().seats.find((s) => s.peerId === getSelfId())?.ready ?? false,
        )
        publishLobby(buildLobby(get))
      }
    },
    onPresence: (payload: PresencePayload, peerId: string) => {
      peerPresence.set(peerId, payload)
      if (get().isHost) {
        rebuildSeatsFromPresence(
          get,
          set,
          get().seats.find((s) => s.peerId === getSelfId())?.ready ?? false,
        )
        publishLobby(buildLobby(get))
      }
    },
    onLobby: (payload: LobbyPayload) => {
      if (get().isHost) return
      const self = getSelfId()
      // Only treat another peer's lobby as proof a host kitchen exists.
      if (payload.hostPeerId && payload.hostPeerId !== self) {
        clearHostLobbyWaiter(true)
      }
      const seats = payload.seats.map((s) => ({
        peerId: s.peerId,
        nickname: s.nickname,
        ready: s.ready,
        seat: s.seat,
        token: s.token,
      }))
      const mySeat = seats.find((s) => s.peerId === self)?.seat ?? null
      const phase = payload.phase ?? (payload.started ? 'playing' : 'waiting')
      let screen = get().screen
      if (payload.started || phase === 'playing') {
        if (screen === 'waiting' || screen === 'seating' || screen === 'joining') {
          screen = 'playing'
        }
      } else if (phase === 'seating') {
        if (screen !== 'seating') {
          analyticsResetMatch(seats.length, false)
          analyticsSetPostContext({
            roomCode: get().roomCode,
            guestId: get().guestId,
          })
        }
        screen = 'seating'
      } else if (
        phase === 'waiting' &&
        (screen === 'seating' || screen === 'joining')
      ) {
        screen = 'waiting'
      }
      set({
        seats,
        mySeat,
        seatingOrder: payload.seatingOrder ?? [],
        isHost: payload.hostPeerId === self,
        screen,
      })
      const myToken = seats.find((s) => s.peerId === self)?.token
      if (myToken) {
        publishPresence({
          nickname: resolveDisplayNickname(get().nickname),
          seat: mySeat,
          ready: true,
          token: myToken,
        })
      }
    },
    onPass: (payload: PassPayload) => {
      if (payload.toSeat !== get().mySeat) return
      set({ pendingPass: payload })
    },
    onServe: (payload: ServePayload) => {
      if (!get().isHost) return
      handleServeAsHost(payload, get, set)
    },
    onRound: (payload: RoundSnapshot) => {
      if (get().isHost) return
      applyRoundLocal(payload, get, set)
    },
  }
}
