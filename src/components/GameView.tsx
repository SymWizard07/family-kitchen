import { useCallback, useMemo, useState } from 'react'
import type { StationObject } from '../game/station'
import { useGameStore } from '../store/gameStore'
import { ProgressBar } from './ProgressBar'
import { RotateHint } from './RotateHint'
import {
  StationCanvas,
  cookwareFromRound,
  ticketFromRound,
} from './StationCanvas'
import { TicketCard } from './TicketCard'

export function GameView() {
  const round = useGameStore((s) => s.round)
  const mySeat = useGameStore((s) => s.mySeat)
  const seatsLen = useGameStore((s) => s.seats.length)
  const screen = useGameStore((s) => s.screen)
  const roundEndMessage = useGameStore((s) => s.roundEndMessage)
  const roundAnalytics = useGameStore((s) => s.roundAnalytics)
  const isHost = useGameStore((s) => s.isHost)
  const isLocal = useGameStore((s) => s.isLocal)
  const continueAfterRound = useGameStore((s) => s.continueAfterRound)
  const cheatCompleteRound = useGameStore((s) => s.cheatCompleteRound)
  const debugTimersPaused = useGameStore((s) => s.debugTimersPaused)
  const debugOverlay = useGameStore((s) => s.debugOverlay)
  const debugToggleOverlay = useGameStore((s) => s.debugToggleOverlay)

  const ticket = useMemo(
    () => ticketFromRound(round, mySeat),
    [round, mySeat],
  )
  const cookware = useMemo(
    () => cookwareFromRound(round, mySeat),
    [round, mySeat],
  )
  const [stacked, setStacked] = useState<NonNullable<StationObject['stacked']>>(
    [],
  )

  const onStackedChange = useCallback((s: StationObject['stacked']) => {
    setStacked(s ? s.map((x) => ({ ...x })) : [])
  }, [])

  const seatCount = Math.max(2, round?.playerCount ?? seatsLen)

  return (
    <div className="game-shell">
      <RotateHint />
      <div className="game-stage">
        <StationCanvas
          ticket={ticket}
          cookware={cookware}
          seatCount={seatCount}
          mySeat={mySeat ?? 0}
          roundNumber={round?.round ?? 1}
          onStackedChange={onStackedChange}
        />
        <div className="game-chrome">
          <TicketCard ticket={ticket} stacked={stacked} />
          <div className="round-chip">
            Seat {(mySeat ?? 0) + 1}/{seatCount}
            {cookware ? ` · ${cookware}` : ''}
          </div>
          {isLocal && screen === 'playing' && (
            <div className="test-debug-panel">
              <button
                type="button"
                className="btn test-cheat-btn"
                title="C"
                onClick={() => cheatCompleteRound()}
              >
                Complete (C)
              </button>
              <button
                type="button"
                className="btn test-cheat-btn"
                title="H"
                onClick={() => debugToggleOverlay()}
              >
                Hulls {debugOverlay ? 'ON' : 'OFF'} (H)
              </button>
              <p className="test-debug-keys">
                T timers{debugTimersPaused ? ' OFF' : ''} · H hulls · X clear · V
                cookware · 1–9 0 - = spawn
              </p>
            </div>
          )}
        </div>
      </div>

      <ProgressBar bar={round?.bar ?? 0.5} round={round?.round ?? 1} />

      {screen === 'roundEnd' && (
        <div
          className={`overlay overlay--round-end overlay--${
            round?.outcome === 'won' ? 'win' : 'loss'
          }`}
        >
          <div
            className={`round-end-card round-end-card--${
              round?.outcome === 'won' ? 'win' : 'loss'
            }`}
          >
            <p className="round-end-kicker">
              {round?.outcome === 'won'
                ? `Round ${round.round} · Service cleared`
                : `Round ${round?.round ?? '?'} · Kitchen down`}
            </p>
            <h2 className="round-end-title">{roundEndMessage}</h2>
            <p className="round-end-copy">
              {round?.outcome === 'won'
                ? 'Heat’s climbing — more cookware unlocks as you rise.'
                : 'Same seats. Wipe the line and fire it back up.'}
            </p>
            {roundAnalytics && (
              <div className="round-end-stats" aria-label="Round stats">
                {roundAnalytics.highlights.map((h) => (
                  <div key={h.label} className="round-end-stat">
                    <span className="round-end-stat-value">{h.value}</span>
                    <span className="round-end-stat-label">{h.label}</span>
                  </div>
                ))}
              </div>
            )}
            {isHost || isLocal ? (
              <button
                type="button"
                className={`lobby-cta-btn ${
                  round?.outcome === 'won'
                    ? 'lobby-cta-btn--create'
                    : 'lobby-cta-btn--join'
                } round-end-cta`}
                onClick={() => continueAfterRound()}
              >
                {round?.outcome === 'won' ? 'Next Round' : 'Try Again'}
              </button>
            ) : (
              <p className="round-end-wait">Waiting for host…</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
