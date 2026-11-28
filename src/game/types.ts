export type CookwareKind = 'cuttingBoard' | 'deepFryer' | 'boilingPot' | 'skillet'

export type PrepKind = 'raw' | 'chopped' | 'fried' | 'boiled' | 'seared'

export type IngredientId =
  | 'bread'
  | 'cheese'
  | 'tomato'
  | 'lettuce'
  | 'patty'
  | 'egg'
  | 'potato'
  | 'onion'
  | 'fish'
  | 'noodles'
  | 'avocado'
  | 'chips'

export type PassableItem =
  | {
      kind: 'ingredient'
      ingredient: IngredientId
      prep: PrepKind
    }
  | {
      kind: 'plate'
      recipeId: string
      stacked: Array<{ ingredient: IngredientId; prep: PrepKind }>
      expiresAt: number
    }

export type PassPayload = {
  toSeat: number
  fromEdge: 'left' | 'right'
  /** Normalized 0–1 vertical position on the receiving edge */
  y: number
  item: PassableItem
}

export type ServePayload = {
  points: number
  recipeId: string
  seat: number
  /** Plate timer expired — subtract full-order points from the kitchen bar. */
  failed?: boolean
}

export type TicketNeed = {
  ingredient: IngredientId
  prep: PrepKind
}

export type TicketAssignment = {
  seat: number
  recipeId: string
  needs: TicketNeed[]
  issuedAt: number
}

export type SpawnEvent = {
  id: string
  seat: number
  ingredient: IngredientId
  prep: PrepKind
}

export type RoundOutcome = 'playing' | 'won' | 'lost'

export type RoundSnapshot = {
  seq: number
  round: number
  /** 0–1 fill fraction; visual bar shrinks from both ends as this drops */
  bar: number
  outcome: RoundOutcome
  tickets: TicketAssignment[]
  cookware: Array<{ seat: number; device: CookwareKind | null }>
  spawns: SpawnEvent[]
  playerCount: number
}

export type PresencePayload = {
  nickname: string
  seat: number | null
  ready: boolean
  /** Unique join-pad ingredient that identifies this chef */
  token?: IngredientId
}

export type LobbySeat = {
  peerId: string
  nickname: string
  ready: boolean
  seat: number
  token: IngredientId
}

export type LobbyPhase = 'waiting' | 'seating' | 'playing'

export type LobbyPayload = {
  hostPeerId: string
  seats: LobbySeat[]
  started: boolean
  phase: LobbyPhase
  /** Clockwise peer order while seating (and after confirm until play). */
  seatingOrder: string[]
}

export type Screen =
  | 'lobby'
  | 'joining'
  | 'waiting'
  | 'seating'
  | 'playing'
  | 'roundEnd'
