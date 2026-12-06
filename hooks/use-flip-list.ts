"use client"

import * as React from "react"

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

export function useFlipList(orderKey: string) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const prevPositionsRef = React.useRef<Map<string, number>>(new Map())

  const capturePositions = React.useCallback(() => {
    const container = containerRef.current
    if (!container || prefersReducedMotion()) return

    const map = new Map<string, number>()
    const nodes = container.querySelectorAll<HTMLElement>("[data-flip-id]")
    nodes.forEach((node) => {
      const id = node.dataset.flipId
      if (!id) return
      const rect = node.getBoundingClientRect()
      if (rect.height > 0) {
        map.set(id, rect.top)
      }
    })
    prevPositionsRef.current = map
  }, [])

  React.useLayoutEffect(() => {
    const prev = prevPositionsRef.current
    const container = containerRef.current
    if (!container || prev.size === 0 || prefersReducedMotion()) {
      prevPositionsRef.current = new Map()
      return
    }

    const nodes = container.querySelectorAll<HTMLElement>("[data-flip-id]")
    const moves: Array<{ node: HTMLElement; deltaY: number }> = []

    // Pass 1: Read all layout measurements before any style writes
    nodes.forEach((node) => {
      const id = node.dataset.flipId
      if (!id) return
      const prevTop = prev.get(id)
      if (prevTop === undefined) return
      const nextRect = node.getBoundingClientRect()
      if (nextRect.height === 0) return

      const deltaY = prevTop - nextRect.top
      if (Math.abs(deltaY) < 1) return

      moves.push({ node, deltaY })
    })

    prevPositionsRef.current = new Map()

    if (moves.length === 0) return

    // Pass 2: Apply inverted transforms in a single write batch
    moves.forEach(({ node, deltaY }) => {
      node.style.transition = "none"
      node.style.transform = `translateY(${deltaY}px)`
    })

    // Single forced reflow to commit starting transforms
    container.getBoundingClientRect()

    const rafId = requestAnimationFrame(() => {
      moves.forEach(({ node }) => {
        node.style.transition = "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)"
        node.style.transform = ""
      })
    })

    const cleanupTimer = window.setTimeout(() => {
      moves.forEach(({ node }) => {
        node.style.transition = ""
        node.style.transform = ""
      })
    }, 360)

    return () => {
      cancelAnimationFrame(rafId)
      window.clearTimeout(cleanupTimer)
    }
  }, [orderKey])

  return { containerRef, capturePositions }
}
