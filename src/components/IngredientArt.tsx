import { useEffect, useRef } from 'react'
import { drawIngredientShape } from '../game/drawIngredient'
import type { IngredientId, PrepKind } from '../game/types'

type Props = {
  ingredient: IngredientId
  prep?: PrepKind
  className?: string
}

export function IngredientArt({
  ingredient,
  prep = 'raw',
  className,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return

    const paint = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const cssSize = Math.max(
        24,
        Math.min(canvas.clientWidth || 72, canvas.clientHeight || 72),
      )
      canvas.width = Math.floor(cssSize * dpr)
      canvas.height = Math.floor(cssSize * dpr)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cssSize, cssSize)
      ctx.translate(cssSize / 2, cssSize / 2)
      drawIngredientShape(ctx, ingredient, prep, cssSize * 0.38)
    }

    paint()
    const ro = new ResizeObserver(paint)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [ingredient, prep])

  return <canvas ref={ref} className={className} aria-hidden />
}
