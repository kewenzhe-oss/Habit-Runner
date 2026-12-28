"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"

const QuickAddHabitModal = dynamic(
  () => import("./quick-add-habit-modal").then((mod) => mod.QuickAddHabitModal),
  { ssr: false }
)

export const QuickAddContext = React.createContext<
  ((trigger: HTMLElement) => void) | null
>(null)

export function QuickAddProvider({
  children,
  isAuthenticated,
}: {
  children: React.ReactNode
  isAuthenticated: boolean
}) {
  const router = useRouter()
  const triggerRef = React.useRef<HTMLElement | null>(null)
  const [open, setOpen] = React.useState(false)
  const [mounted, setMounted] = React.useState(false)

  const openQuickAdd = React.useCallback((trigger: HTMLElement) => {
    triggerRef.current = trigger
    setMounted(true)
    setOpen(true)
  }, [])

  return (
    <QuickAddContext.Provider value={openQuickAdd}>
      {children}
      {mounted && (
        <QuickAddHabitModal
          open={open}
          onOpenChange={setOpen}
          isAuthenticated={isAuthenticated}
          getReturnFocus={() =>
            triggerRef.current?.isConnected
              ? triggerRef.current
              : document.getElementById("main-content")
          }
          onSuccess={() => router.refresh()}
        />
      )}
    </QuickAddContext.Provider>
  )
}
