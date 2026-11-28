import { useEffect, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import {
  encodeJoinCode,
  JOIN_CODE_LENGTH,
  JOIN_PAD,
  joinIngredientLabel,
} from '../utils/joinCode'
import type { IngredientId } from '../game/types'
import { IngredientArt } from './IngredientArt'
import { RotateHint } from './RotateHint'

export function JoinScreen() {
  const connectAsGuest = useGameStore((s) => s.connectAsGuest)
  const leaveToLobby = useGameStore((s) => s.leaveToLobby)
  const lobbyError = useGameStore((s) => s.lobbyError)
  const status = useGameStore((s) => s.status)
  const [picked, setPicked] = useState<IngredientId[]>([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!lobbyError) return
    setPicked([])
    setSubmitting(false)
  }, [lobbyError])

  const clear = () => {
    setPicked([])
    setSubmitting(false)
    useGameStore.setState({ lobbyError: '' })
  }

  const tap = (id: IngredientId) => {
    if (submitting || picked.length >= JOIN_CODE_LENGTH) return
    const next = [...picked, id]
    setPicked(next)
    if (next.length < JOIN_CODE_LENGTH) return
    setSubmitting(true)
    useGameStore.setState({ lobbyError: '' })
    void connectAsGuest(encodeJoinCode(next)).finally(() => {
      setSubmitting(false)
    })
  }

  return (
    <div className="join-screen">
      <RotateHint />
      <div className="join-screen-main">
        <header className="join-screen-header">
          <button
            type="button"
            className="btn"
            onClick={() => void leaveToLobby()}
          >
            Back
          </button>
          <h1 className="join-screen-title">Enter kitchen code</h1>
          <button
            type="button"
            className="btn join-clear-btn"
            onClick={clear}
            disabled={picked.length === 0 && !lobbyError}
          >
            Clear
          </button>
        </header>

        <div className="join-slots" aria-label={`Code progress ${picked.length} of ${JOIN_CODE_LENGTH}`}>
          {Array.from({ length: JOIN_CODE_LENGTH }, (_, i) => {
            const id = picked[i]
            return (
              <div
                key={i}
                className={`join-slot${id ? ' join-slot--filled' : ''}`}
              >
                {id ? (
                  <>
                    <IngredientArt ingredient={id} className="join-slot-art" />
                    <span className="join-slot-label">{joinIngredientLabel(id)}</span>
                  </>
                ) : (
                  <span className="join-slot-empty">{i + 1}</span>
                )}
              </div>
            )
          })}
        </div>

        {(lobbyError || (submitting && status)) && (
          <p className="join-screen-status" role="status">
            {lobbyError || status}
          </p>
        )}

        <div className="join-pad" role="group" aria-label="Ingredient pad">
          {JOIN_PAD.map((id) => (
            <button
              key={id}
              type="button"
              className="join-pad-key"
              disabled={submitting || picked.length >= JOIN_CODE_LENGTH}
              onClick={() => tap(id)}
            >
              <IngredientArt ingredient={id} className="join-pad-art" />
              <span className="join-pad-label">{joinIngredientLabel(id)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
