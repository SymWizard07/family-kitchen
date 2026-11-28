import { useMemo } from 'react'
import { getSelfId } from '../net/trysteroRoom'
import { useGameStore } from '../store/gameStore'
import { joinIngredientLabel } from '../utils/joinCode'
import type { IngredientId } from '../game/types'
import { IngredientArt } from './IngredientArt'
import { RotateHint } from './RotateHint'

export function SeatingScreen() {
  const isHost = useGameStore((s) => s.isHost)
  const seats = useGameStore((s) => s.seats)
  const seatingOrder = useGameStore((s) => s.seatingOrder)
  const pickSeatToken = useGameStore((s) => s.pickSeatToken)
  const clearSeating = useGameStore((s) => s.clearSeating)
  const confirmSeating = useGameStore((s) => s.confirmSeating)
  const leaveToLobby = useGameStore((s) => s.leaveToLobby)
  const status = useGameStore((s) => s.status)

  const selfId = getSelfId()
  const me = seats.find((s) => s.peerId === selfId)
  const complete = seatingOrder.length === seats.length && seats.length >= 2

  const seatedTokens = useMemo(() => {
    const set = new Set<IngredientId>()
    for (const peerId of seatingOrder) {
      const p = seats.find((s) => s.peerId === peerId)
      if (p) set.add(p.token)
    }
    return set
  }, [seatingOrder, seats])

  if (!isHost) {
    return (
      <div className="seating seating--guest">
        <RotateHint />
        <div className="seating-guest-card">
          <p className="seating-kicker">You are</p>
          {me && (
            <>
              <div className="seating-guest-art-wrap">
                <IngredientArt ingredient={me.token} className="seating-guest-art" />
              </div>
              <h1 className="seating-guest-name">{joinIngredientLabel(me.token)}</h1>
            </>
          )}
          <p className="waiting-hint">
            Hold this up — the host is seating the table from your screens.
          </p>
        </div>
      </div>
    )
  }

  const n = seats.length
  const size = 100
  const cx = size / 2
  const cy = size / 2
  const ringR = 38
  const plateR = Math.min(12, 52 / Math.max(n, 1))

  const platePositions = Array.from({ length: n }, (_, i) => {
    const angle = -Math.PI / 2 + (i / n) * Math.PI * 2
    return {
      i,
      x: cx + ringR * Math.cos(angle),
      y: cy + ringR * Math.sin(angle),
      peerId: seatingOrder[i] ?? null,
    }
  })

  return (
    <div className="seating">
      <RotateHint />
      <div className="seating-main">
        <section className="seating-table" aria-label="Table seating">
          <header className="seating-header">
            <h1 className="waiting-heading">Seat the table</h1>
            <p className="waiting-hint">
              Tap chefs clockwise — left passes that way, right the other.
            </p>
          </header>

          <div className="seating-ring-stage">
          <div
            className="seating-ring-wrap"
            aria-label={`${seatingOrder.length} of ${seats.length} seats filled`}
          >
            <svg
              className="seating-ring"
              viewBox={`0 0 ${size} ${size}`}
              aria-hidden
            >
              <circle
                className="seating-ring-path"
                cx={cx}
                cy={cy}
                r={ringR}
                fill="none"
              />
            </svg>

            {platePositions.map((p) => {
              const player = p.peerId
                ? seats.find((s) => s.peerId === p.peerId)
                : null
              const diameter = plateR * 2
              return (
                <div
                  key={p.i}
                  className={`seating-plate-slot${player ? ' seating-plate-slot--filled' : ''}`}
                  style={{
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    width: `${diameter}%`,
                  }}
                >
                  <span className="seating-plate-index">{p.i + 1}</span>
                  {player && (
                    <IngredientArt
                      ingredient={player.token}
                      className="seating-plate-art"
                    />
                  )}
                </div>
              )
            })}
          </div>
          </div>

          <p className="seating-progress" aria-live="polite">
            {seatingOrder.length}/{seats.length} seated
            {status ? ` · ${status}` : ''}
          </p>
        </section>

        <section className="seating-controls">
          <div
            className={`join-pad seating-pad seating-pad--n${seats.length}`}
            role="group"
            aria-label="Seat chefs"
          >
            {seats.map((chef) => {
              const seated = seatedTokens.has(chef.token)
              return (
                <button
                  key={chef.peerId}
                  type="button"
                  className={`join-pad-key${seated ? ' seating-pad-key--seated' : ''}`}
                  disabled={seated || complete}
                  onClick={() => pickSeatToken(chef.token)}
                >
                  <IngredientArt ingredient={chef.token} className="join-pad-art" />
                  <span className="join-pad-label">
                    {joinIngredientLabel(chef.token)}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="waiting-actions seating-actions">
            <button
              type="button"
              className="lobby-cta-btn lobby-cta-btn--create"
              disabled={!complete}
              onClick={() => confirmSeating()}
            >
              Confirm seats
            </button>
            <button
              type="button"
              className="lobby-cta-btn lobby-cta-btn--join"
              onClick={() => clearSeating()}
              disabled={seatingOrder.length <= 1}
            >
              Clear
            </button>
            <button
              type="button"
              className="lobby-cta-btn lobby-cta-btn--leave"
              onClick={() => void leaveToLobby()}
            >
              Leave
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
