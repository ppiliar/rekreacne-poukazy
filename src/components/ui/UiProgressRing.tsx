export interface UiProgressRingProps {
  value: number
  size?: number
  strokeWidth?: number
  ariaLabel?: string
}

export function UiProgressRing({
  value,
  size = 110,
  strokeWidth = 10,
  ariaLabel = 'Čerpanie ročného limitu'
}: UiProgressRingProps) {
  const clampedValue = Math.min(100, Math.max(0, Math.round(value || 0)))
  const center = size / 2
  const radius = Math.max(0, (size - strokeWidth) / 2)
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - clampedValue / 100)

  return (
    <div
      className="ui-ring"
      style={{ width: `${size}px`, height: `${size}px` }}
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={clampedValue}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="ui-ring-svg"
        aria-hidden="true"
      >
        <circle
          className="ui-ring-track"
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
        />
        <circle
          className="ui-ring-fill"
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeOpacity={clampedValue <= 0 ? 0 : 1}
        />
      </svg>
      <span className="ui-ring-label">{clampedValue}%</span>
    </div>
  )
}
