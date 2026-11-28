import { joinRoom, selfId } from '@trystero-p2p/mqtt'
import type { Room } from '@trystero-p2p/core'
import type {
  LobbyPayload,
  PassPayload,
  PresencePayload,
  RoundSnapshot,
  ServePayload,
} from '../game/types'
import { clearRoomUrl, normalizeRoomCode, updatePrivateRoomUrl } from '../utils/roomUrl'

export const TRYSTERO_APP_ID = 'family-kitchen'
const HANDSHAKE_TIMEOUT_MS = 30_000

type TurnServer = {
  urls: string | string[]
  username?: string
  credential?: string
}

/**
 * Metered Open Relay — free public TURN so cross-NAT / cellular peers can
 * connect when STUN-only hole-punching fails (common over the internet).
 * Prefer VITE_METERED_TURN_API_URL for time-limited credentials when available.
 */
const OPEN_RELAY_TURN: TurnServer[] = [
  {
    urls: [
      'stun:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:80?transport=tcp',
      'turn:openrelay.metered.ca:443',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
]

let cachedTurnConfig: TurnServer[] | null = null

async function resolveTurnConfig(): Promise<TurnServer[]> {
  if (cachedTurnConfig) return cachedTurnConfig

  const apiUrl = import.meta.env.VITE_METERED_TURN_API_URL as string | undefined
  if (apiUrl) {
    try {
      const res = await fetch(apiUrl)
      if (res.ok) {
        const data = (await res.json()) as unknown
        if (Array.isArray(data) && data.length > 0) {
          cachedTurnConfig = data as TurnServer[]
          return cachedTurnConfig
        }
      }
    } catch {
      // Fall through to Open Relay static credentials.
    }
  }

  cachedTurnConfig = OPEN_RELAY_TURN
  return cachedTurnConfig
}

export type RoomHandlers = {
  onStatus?: (status: string) => void
  onJoinError?: (peerId: string, error: string) => void
  onPeerJoin?: (peerId: string, peerCount: number) => void
  onPeerLeave?: (peerId: string, peerCount: number) => void
  onPresence?: (payload: PresencePayload, peerId: string) => void
  onLobby?: (payload: LobbyPayload, peerId: string) => void
  onPass?: (payload: PassPayload, peerId: string) => void
  onServe?: (payload: ServePayload, peerId: string) => void
  onRound?: (payload: RoundSnapshot, peerId: string) => void
}

let room: Room | null = null
let connectedPeers = new Set<string>()
let activeRoomName = ''
let handlers: RoomHandlers = {}

let sendPresence: ((data: PresencePayload, peerId?: string) => Promise<unknown>) | null =
  null
let sendLobby: ((data: LobbyPayload, peerId?: string) => Promise<unknown>) | null = null
let sendPass: ((data: PassPayload, peerId?: string) => Promise<unknown>) | null = null
let sendServe: ((data: ServePayload, peerId?: string) => Promise<unknown>) | null = null
let sendRound: ((data: RoundSnapshot, peerId?: string) => Promise<unknown>) | null = null

const hasRequiredCrypto = Boolean(
  typeof window !== 'undefined' && window.crypto?.subtle,
)

export function getSelfId(): string {
  return selfId
}

export function getActiveRoomName(): string {
  return activeRoomName
}

export function getConnectedPeerCount(): number {
  return connectedPeers.size
}

export function getConnectedPeerIds(): string[] {
  return Array.from(connectedPeers)
}

export function hasRequiredCryptoContext(): boolean {
  return hasRequiredCrypto
}

export async function leaveRoom(): Promise<void> {
  const active = room
  room = null
  connectedPeers = new Set()
  activeRoomName = ''
  handlers = {}
  sendPresence = null
  sendLobby = null
  sendPass = null
  sendServe = null
  sendRound = null
  clearRoomUrl()

  if (active) {
    await active.leave()
  }
}

export function publishPresence(payload: PresencePayload, peerId?: string): void {
  void sendPresence?.(payload, peerId)
}

export function publishLobby(payload: LobbyPayload, peerId?: string): void {
  void sendLobby?.(payload, peerId)
}

export function publishPass(payload: PassPayload, peerId?: string): void {
  void sendPass?.(payload, peerId)
}

export function publishServe(payload: ServePayload, peerId?: string): void {
  void sendServe?.(payload, peerId)
}

export function publishRound(payload: RoundSnapshot, peerId?: string): void {
  void sendRound?.(payload, peerId)
}

function attachRoomActions(activeRoom: Room): void {
  const presenceAction = activeRoom.makeAction<PresencePayload>('presence')
  sendPresence = (data, peerId) =>
    peerId ? presenceAction.send(data, { target: peerId }) : presenceAction.send(data)
  presenceAction.onMessage = (data, { peerId }) => {
    handlers.onPresence?.(data, peerId)
  }

  const lobbyAction = activeRoom.makeAction<LobbyPayload>('lobby')
  sendLobby = (data, peerId) =>
    peerId ? lobbyAction.send(data, { target: peerId }) : lobbyAction.send(data)
  lobbyAction.onMessage = (data, { peerId }) => {
    handlers.onLobby?.(data, peerId)
  }

  const passAction = activeRoom.makeAction<PassPayload>('pass')
  sendPass = (data, peerId) =>
    peerId ? passAction.send(data, { target: peerId }) : passAction.send(data)
  passAction.onMessage = (data, { peerId }) => {
    handlers.onPass?.(data, peerId)
  }

  const serveAction = activeRoom.makeAction<ServePayload>('serve')
  sendServe = (data, peerId) =>
    peerId ? serveAction.send(data, { target: peerId }) : serveAction.send(data)
  serveAction.onMessage = (data, { peerId }) => {
    handlers.onServe?.(data, peerId)
  }

  const roundAction = activeRoom.makeAction<RoundSnapshot>('round')
  sendRound = (data, peerId) =>
    peerId ? roundAction.send(data, { target: peerId }) : roundAction.send(data)
  roundAction.onMessage = (data, { peerId }) => {
    handlers.onRound?.(data, peerId)
  }
}

export class SecureContextError extends Error {
  constructor() {
    super(
      'This browser needs a secure context (HTTPS or localhost). On phones use the https:// Network URL from npm run dev:host — not plain http.',
    )
    this.name = 'SecureContextError'
  }
}

export async function joinNamedRoom(
  roomName: string,
  urlRole: 'host' | 'guest' | undefined,
  nextHandlers: RoomHandlers,
): Promise<void> {
  const normalizedRoomName = normalizeRoomCode(roomName)
  if (!normalizedRoomName) return

  if (room) {
    await room.leave()
    room = null
    connectedPeers = new Set()
  }

  handlers = nextHandlers
  activeRoomName = normalizedRoomName
  connectedPeers = new Set()
  sendPresence = null
  sendLobby = null
  sendPass = null
  sendServe = null
  sendRound = null

  updatePrivateRoomUrl(normalizedRoomName, urlRole)

  if (!hasRequiredCrypto) {
    handlers.onStatus?.('Needs HTTPS or localhost')
    throw new SecureContextError()
  }

  handlers.onStatus?.('Joining room...')

  const turnConfig = await resolveTurnConfig()

  room = joinRoom(
    {
      appId: TRYSTERO_APP_ID,
      turnConfig,
    },
    normalizedRoomName,
    {
      handshakeTimeoutMs: HANDSHAKE_TIMEOUT_MS,
      onJoinError: ({ peerId, error }) => {
        handlers.onJoinError?.(peerId, formatError(error))
      },
    },
  )

  attachRoomActions(room)

  room.onPeerJoin = (peerId) => {
    connectedPeers.add(peerId)
    handlers.onPeerJoin?.(peerId, connectedPeers.size)
    handlers.onStatus?.(
      connectedPeers.size
        ? `Connected · ${connectedPeers.size + 1} devices`
        : 'Connected',
    )
  }

  room.onPeerLeave = (peerId) => {
    connectedPeers.delete(peerId)
    handlers.onStatus?.(
      connectedPeers.size
        ? `Connected · ${connectedPeers.size + 1} devices`
        : 'Waiting for players',
    )
    handlers.onPeerLeave?.(peerId, connectedPeers.size)
  }

  // Surface ICE / TURN failures that never open a data channel
  const roomWithError = room as Room & {
    onError?: (err: { code?: string; message?: string; turnConfigured?: boolean }) => void
  }
  roomWithError.onError = (err) => {
    if (err?.code === 'peer-connect-failed') {
      const hint = err.turnConfigured
        ? 'Connection blocked by network — try again or another network.'
        : 'Connection blocked by network (TURN needed).'
      handlers.onStatus?.(hint)
      handlers.onJoinError?.('local', hint)
    }
  }

  handlers.onStatus?.('Waiting for players')
}

function formatError(error: unknown): string {
  if (!error) return 'Unknown error'
  if (error instanceof Error) return error.message
  return String(error)
}
