import { getSelfId } from '../net/trysteroRoom'
import { useGameStore } from '../store/gameStore'
import { decodeJoinCode, joinIngredientLabel } from '../utils/joinCode'
import { IngredientArt } from './IngredientArt'
import { RotateHint } from './RotateHint'

export function WaitingRoom() {
  const store = useGameStore()
  const codeIngredients = decodeJoinCode(store.roomCode)
  const chefCount = store.seats.length
  const me = store.seats.find((s) => s.peerId === getSelfId())

  return (
    <div className="waiting">
      <RotateHint />
      <div className="waiting-main waiting-main--simple">
        {store.isHost && codeIngredients && (
          <section className="waiting-code" aria-label="Kitchen join code">
            <h1 className="waiting-heading">Show these tickets</h1>
            <p className="waiting-hint">Friends tap this order on their join pad</p>
            <div className="code-tickets">
              {codeIngredients.map((id, i) => (
                <div key={`${id}-${i}`} className="code-ticket">
                  <div className="code-ticket-pins" aria-hidden />
                  <span className="code-ticket-index">{i + 1}</span>
                  <div className="code-ticket-art-wrap">
                    <IngredientArt ingredient={id} className="code-ticket-art" />
                  </div>
                  <span className="code-ticket-label">{joinIngredientLabel(id)}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {!store.isHost && (
          <section className="waiting-guest">
            <h1 className="waiting-heading">You&apos;re in the kitchen</h1>
            <p className="waiting-hint">Waiting for the host to start seating…</p>
            {me && (
              <div className="waiting-identity">
                <p className="seating-kicker">You are</p>
                <div className="waiting-identity-art-wrap">
                  <IngredientArt ingredient={me.token} className="waiting-identity-art" />
                </div>
                <p className="waiting-identity-name">{joinIngredientLabel(me.token)}</p>
              </div>
            )}
          </section>
        )}

        {store.isHost && me && (
          <div className="waiting-host-identity" aria-label="Your chef token">
            <span className="seating-kicker">You are</span>
            <IngredientArt ingredient={me.token} className="waiting-host-identity-art" />
            <span className="waiting-host-identity-name">{joinIngredientLabel(me.token)}</span>
          </div>
        )}

        <div className="waiting-footer">
          <p className="waiting-count" aria-live="polite">
            {chefCount}/8 chefs joined
          </p>
          <p className="status-line">{store.status}</p>
          <div className="waiting-actions">
            {store.isHost && (
              <button
                type="button"
                className="lobby-cta-btn lobby-cta-btn--create"
                onClick={() => store.beginSeating()}
                disabled={chefCount < 2}
              >
                Start
              </button>
            )}
            <button
              type="button"
              className="lobby-cta-btn lobby-cta-btn--leave"
              onClick={() => void store.leaveToLobby()}
            >
              Leave
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
