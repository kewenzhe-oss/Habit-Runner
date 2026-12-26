"use client"

import * as React from "react"
import { createPortal } from "react-dom"

import { IconKeys, Icons } from "@/components/icons"

export interface OrbLaunchParams {
  sourceEl: HTMLElement | null
  iconKey: IconKeys
  color?: string
  onLand?: () => void
}

interface ActiveOrb {
  id: number
  iconKey: IconKeys
  color: string
  startX: number
  startY: number
  endX: number
  endY: number
  onLand?: () => void
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

function FlyingOrb({
  orb,
  onDone,
}: {
  orb: ActiveOrb
  onDone: (id: number) => void
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const landedRef = React.useRef(false)
  const onLandRef = React.useRef(orb.onLand)
  const onDoneRef = React.useRef(onDone)
  onLandRef.current = orb.onLand
  onDoneRef.current = onDone

  React.useEffect(() => {
    const duration = 380
    const startTime = performance.now()
    let rafId = 0

    const finish = () => {
      if (!landedRef.current) {
        landedRef.current = true
        onLandRef.current?.()
      }
      onDoneRef.current(orb.id)
    }

    const ctrlX = (orb.startX + orb.endX) / 2 + (orb.endX - orb.startX) * 0.12
    const ctrlY = Math.min(orb.startY, orb.endY) - 44

    const tick = (now: number) => {
      const elapsed = now - startTime
      const rawT = Math.min(1, elapsed / duration)
      const t = 1 - Math.pow(1 - rawT, 3)

      const oneMinusT = 1 - t
      const x =
        oneMinusT * oneMinusT * orb.startX +
        2 * oneMinusT * t * ctrlX +
        t * t * orb.endX
      const y =
        oneMinusT * oneMinusT * orb.startY +
        2 * oneMinusT * t * ctrlY +
        t * t * orb.endY

      const scale =
        rawT < 0.25
          ? 1 + (rawT / 0.25) * 0.12
          : 1.12 - ((rawT - 0.25) / 0.75) * 0.7
      const opacity = rawT > 0.85 ? 1 - ((rawT - 0.85) / 0.15) * 0.35 : 1

      if (ref.current) {
        ref.current.style.transform = `translate3d(${x - 18}px, ${y - 18}px, 0) scale(${scale})`
        ref.current.style.opacity = String(opacity)
      }

      if (rawT < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        finish()
      }
    }

    rafId = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(rafId)
      if (!landedRef.current) {
        landedRef.current = true
        onLandRef.current?.()
      }
    }
  }, [orb.id, orb.startX, orb.startY, orb.endX, orb.endY])

  const IconComponent = Icons[orb.iconKey] || Icons.sun

  return (
    <div
      ref={ref}
      style={{
        transform: `translate3d(${orb.startX - 18}px, ${orb.startY - 18}px, 0)`,
        backgroundColor: orb.color,
      }}
      className="fixed left-0 top-0 flex h-9 w-9 items-center justify-center rounded-full text-white shadow-md will-change-transform"
    >
      <IconComponent className="h-4 w-4" aria-hidden="true" />
    </div>
  )
}

export function useOrbFlight(targetRef: React.RefObject<HTMLElement | null>) {
  const [orbs, setOrbs] = React.useState<ActiveOrb[]>([])
  const [mounted, setMounted] = React.useState(false)
  const nextIdRef = React.useRef(1)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  const removeOrb = React.useCallback((id: number) => {
    setOrbs((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const launchOrb = React.useCallback(
    ({
      sourceEl,
      iconKey,
      color = "#16A34A",
      onLand,
    }: OrbLaunchParams): boolean => {
      const targetEl = targetRef.current
      if (!sourceEl || !targetEl || prefersReducedMotion()) {
        onLand?.()
        return false
      }

      const sourceRect = sourceEl.getBoundingClientRect()
      const targetRect = targetEl.getBoundingClientRect()

      if (
        sourceRect.width === 0 ||
        sourceRect.height === 0 ||
        targetRect.width === 0 ||
        targetRect.height === 0
      ) {
        onLand?.()
        return false
      }

      const id = nextIdRef.current++
      setOrbs((prev) => [
        ...prev,
        {
          id,
          iconKey,
          color,
          startX: sourceRect.left + sourceRect.width / 2,
          startY: sourceRect.top + sourceRect.height / 2,
          endX: targetRect.left + targetRect.width / 2,
          endY: targetRect.top + targetRect.height / 2,
          onLand,
        },
      ])
      return true
    },
    [targetRef]
  )

  const OrbLayer = React.useMemo(() => {
    if (!mounted || typeof document === "undefined" || orbs.length === 0) {
      return null
    }
    return createPortal(
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-50"
      >
        {orbs.map((orb) => (
          <FlyingOrb key={orb.id} orb={orb} onDone={removeOrb} />
        ))}
      </div>,
      document.body
    )
  }, [mounted, orbs, removeOrb])

  return { launchOrb, OrbLayer }
}
