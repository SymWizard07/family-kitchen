type Props = {
  bar: number
  round: number
}

/** Bar starts mid-width and grows/shrinks; visually collapses from both ends. */
export function ProgressBar({ bar, round }: Props) {
  const pct = Math.max(0, Math.min(1, bar)) * 100
  return (
    <div className="progress-wrap">
      <div className="progress-track" aria-label="Kitchen stamina">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="progress-label">Round {round}</p>
    </div>
  )
}
