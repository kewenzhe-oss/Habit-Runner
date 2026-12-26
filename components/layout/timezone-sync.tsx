"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import { getBrowserTimeZone } from "@/lib/domain/date"

interface TimezoneSyncProps {
  userId: string
  currentTimezone: string
}

export function TimezoneSync({ userId, currentTimezone }: TimezoneSyncProps) {
  const router = useRouter()

  React.useEffect(() => {
    if (!userId || currentTimezone !== "UTC") return

    const browserTz = getBrowserTimeZone()
    if (!browserTz || browserTz === "UTC" || browserTz === "Etc/UTC") return

    const storageKey = `hr_tz_synced_${userId}`
    try {
      if (sessionStorage.getItem(storageKey) === browserTz) return
    } catch {
      // ignore storage errors
    }

    let cancelled = false
    fetch(`/api/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone: browserTz }),
    })
      .then((res) => {
        if (!res.ok) throw new Error("Timezone sync failed")
        try {
          sessionStorage.setItem(storageKey, browserTz)
        } catch {
          // The sync still succeeded when browser storage is unavailable.
        }
        if (!cancelled) {
          router.refresh()
        }
      })
      .catch(() => {
        try {
          sessionStorage.removeItem(storageKey)
        } catch {
          // Retry remains available through the effect lifecycle.
        }
      })

    return () => {
      cancelled = true
    }
  }, [userId, currentTimezone, router])

  return null
}
