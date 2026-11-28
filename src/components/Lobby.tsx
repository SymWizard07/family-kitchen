import { useEffect, useRef } from 'react'
import { drawCookwareShape } from '../game/drawCookware'
import { drawIngredientShape } from '../game/drawIngredient'
import { useGameStore } from '../store/gameStore'
import { getOrCreateGuestId, setStoredNickname } from '../utils/identity'
import { generateRoomCode } from '../utils/joinCode'
import { RotateHint } from './RotateHint'

function LobbyProp({
  kind,
  className,
}: {
  kind: 'skillet' | 'tomato'
  className: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return

    const paint = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const css = Math.max(48, Math.min(canvas.clientWidth, canvas.clientHeight) || 96)
      canvas.width = Math.floor(css * dpr)
      canvas.height = Math.floor(css * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, css, css)
      ctx.translate(css / 2, css / 2)
      const r = css * 0.36
      if (kind === 'skillet') {
        ctx.rotate(-0.35)
        drawCookwareShape(ctx, 'skillet', r, 0, { label: false })
      } else {
        ctx.rotate(0.2)
        drawIngredientShape(ctx, 'tomato', 'raw', r)
      }
    }

    paint()
    const ro = new ResizeObserver(paint)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [kind])

  return <canvas ref={ref} className={className} aria-hidden />
}

export function Lobby() {
  const store = useGameStore()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const raysRef = useRef<HTMLDivElement>(null)
  const insecureLan =
    typeof window !== 'undefined' &&
    !window.isSecureContext &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'

  useEffect(() => {
    const syncRays = () => {
      const title = titleRef.current
      const rays = raysRef.current
      if (!title || !rays) return
      const box = title.getBoundingClientRect()
      rays.style.setProperty('--rays-x', `${box.left + box.width / 2}px`)
      rays.style.setProperty('--rays-y', `${box.top + box.height / 2}px`)
    }
    syncRays()
    window.addEventListener('resize', syncRays)
    window.visualViewport?.addEventListener('resize', syncRays)
    window.visualViewport?.addEventListener('scroll', syncRays)
    const ro = new ResizeObserver(syncRays)
    if (titleRef.current) ro.observe(titleRef.current)
    if (document.fonts?.ready) void document.fonts.ready.then(syncRays)
    return () => {
      window.removeEventListener('resize', syncRays)
      window.visualViewport?.removeEventListener('resize', syncRays)
      window.visualViewport?.removeEventListener('scroll', syncRays)
      ro.disconnect()
    }
  }, [])

  const ensureIdentity = () => {
    getOrCreateGuestId()
    store.setNickname('Chef')
    setStoredNickname('Chef')
  }

  return (
    <div className="lobby">
      <div ref={raysRef} className="lobby-rays" aria-hidden />
      <RotateHint />
      <div className="lobby-brand">
        <div className="lobby-hero">
          <LobbyProp kind="skillet" className="lobby-prop lobby-prop--skillet" />
          <LobbyProp kind="tomato" className="lobby-prop lobby-prop--tomato" />
          <div className="lobby-title-rock">
            <h1 ref={titleRef} className="lobby-title">
              <span className="lobby-title-line lobby-title-line--family">Family</span>
              <span className="lobby-title-line lobby-title-line--kitchen">Kitchen</span>
            </h1>
          </div>
        </div>
      </div>

      <div className="lobby-cta">
        {(store.lobbyError || insecureLan) && (
          <div className="lobby-alert">
            {store.lobbyError ||
              'This page is plain HTTP on a LAN address, so WebRTC cannot start. On the PC run npm run dev:host (HTTPS), open the https:// Network URL on every device, and accept the certificate warning.'}
          </div>
        )}
        <button
          type="button"
          className="lobby-cta-btn lobby-cta-btn--create"
          disabled={insecureLan}
          onClick={() => {
            ensureIdentity()
            void store.connectAsHost(generateRoomCode())
          }}
        >
          Create Kitchen
        </button>
        <button
          type="button"
          className="lobby-cta-btn lobby-cta-btn--join"
          disabled={insecureLan}
          onClick={() => {
            ensureIdentity()
            store.openJoinScreen()
          }}
        >
          Join Kitchen
        </button>
      </div>
    </div>
  )
}
