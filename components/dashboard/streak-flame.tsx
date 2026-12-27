"use client"

import * as React from "react"

import { formatLocalizedDays, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const flamePath =
  "M57 5C58 22 76 31 87 49C94 60 98 71 96 83C94 103 78 115 56 115C34 115 16 100 16 79C16 64 23 52 34 43C34 53 38 61 45 64C40 42 51 26 57 5Z"
const liquidPath = "M0 8C15 3 27 12 42 8S66 3 80 8S101 12 112 6V150H0Z"

export function StreakFlame({
  days,
  fill,
  fused,
  rest,
}: {
  days: number
  fill: number
  fused: boolean
  rest: boolean
}) {
  const { dict, locale } = useI18n()
  const id = React.useId()
  const label = formatLocalizedDays(days, locale)
  const [dayCount, ...dayUnitParts] = label.split(" ")
  const dayUnit = dayUnitParts.join(" ")
  const previousFused = React.useRef(fused)
  const [ignite, setIgnite] = React.useState(false)

  React.useEffect(() => {
    if (previousFused.current !== fused) {
      setIgnite(fused)
      previousFused.current = fused
    }
  }, [fused])

  const waterline = fill > 0 ? 106 - fill * 122 : 117
  const levelStyle = { transform: `translateY(${waterline}px)` }
  return (
    <span
      data-streak-flame=""
      data-fill={fill}
      data-days={days}
      data-ignited={ignite && !rest ? "" : undefined}
      role="img"
      aria-label={`${dict.dashboard.compass.streakUnit} ${label}`}
      className="relative inline-grid w-20 shrink-0 place-items-center self-end"
    >
      {fused && !rest && (
        <span className="streak-flame-glow absolute inset-[18%_8%_8%] rounded-full" />
      )}
      <svg
        viewBox="0 0 112 120"
        className="streak-flame-art relative block h-20 w-[4.75rem] overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={`${id}-shape`}>
            <path d={flamePath} />
          </clipPath>
          <clipPath id={`${id}-level`}>
            <path
              d={liquidPath}
              style={levelStyle}
              className="streak-flame-level"
            />
          </clipPath>
          <linearGradient
            id={`${id}-color`}
            x1="0"
            y1="0"
            x2="0"
            y2="120"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={rest ? "#eee1ff" : "#ffd081"} />
            <stop offset="100%" stopColor={rest ? "#af8ad1" : "#f26a2d"} />
          </linearGradient>
          <linearGradient id={`${id}-light`}>
            <stop offset="0%" stopColor="#fff4dd" stopOpacity="0" />
            <stop offset="50%" stopColor="#fff4dd" stopOpacity=".72" />
            <stop offset="100%" stopColor="#fff4dd" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d={flamePath}
          strokeWidth="1.5"
          className="fill-muted stroke-border/80"
        />
        <g clipPath={`url(#${id}-shape)`}>
          <g clipPath={`url(#${id}-level)`}>
            <path d={flamePath} fill={`url(#${id}-color)`} />
            {ignite && !rest && (
              <rect
                x="-46"
                y="0"
                width="40"
                height="120"
                fill={`url(#${id}-light)`}
                className="streak-flame-sheen"
              />
            )}
          </g>
        </g>
      </svg>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center text-foreground",
          fill > 0 && "dark:text-state-complete-foreground"
        )}
      >
        <span className="text-2xl font-semibold tabular-nums leading-none">
          {dayCount}
        </span>
        <span className="mt-0.5 text-[0.6875rem] font-medium leading-none">
          {dayUnit}
        </span>
      </span>
    </span>
  )
}
