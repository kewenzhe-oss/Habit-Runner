"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { signOut } from "next-auth/react"

import { getBrowserTimeZone } from "@/lib/domain/date"
import { formatLocalizedDate, useI18n } from "@/lib/i18n"
import { triggerHaptic } from "@/lib/haptics"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Australia/Sydney",
]

interface AccountProfileCardProps {
  userId?: string
  email?: string | null
  joinedAt?: string | null
  timezone?: string | null
}

export function AccountProfileCard({
  userId,
  email,
  joinedAt,
  timezone,
}: AccountProfileCardProps) {
  const router = useRouter()
  const { dict, locale, format } = useI18n()
  const copy = dict.item.settingsPage.account
  const joinedDate = joinedAt ? joinedAt.slice(0, 10) : ""
  const [selectedTz, setSelectedTz] = React.useState(timezone || "UTC")
  const [isSavingTz, setIsSavingTz] = React.useState(false)

  React.useEffect(() => {
    if (timezone) {
      setSelectedTz(timezone)
    }
  }, [timezone])

  const timezoneOptions = React.useMemo(() => {
    const browserTz = getBrowserTimeZone()
    const set = new Set<string>(COMMON_TIMEZONES)
    if (timezone) set.add(timezone)
    if (browserTz) set.add(browserTz)
    return Array.from(set)
  }, [timezone])

  const handleTimezoneSave = async (nextTz: string) => {
    if (!userId || !nextTz || nextTz === timezone) return
    setIsSavingTz(true)
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone: nextTz }),
      })
      if (!res.ok) throw new Error("Failed to update timezone")
      setSelectedTz(nextTz)
      toast({
        description:
          locale === "zh" ? "时区已更新" : "Time zone updated",
      })
      router.refresh()
    } catch {
      toast({
        title: dict.common.notifications.updateFailed,
        description: dict.common.notifications.networkError,
        variant: "destructive",
      })
    } finally {
      setIsSavingTz(false)
    }
  }

  return (
    <Card className="overflow-hidden border-border/80 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Icons.userAlt aria-hidden="true" className="h-4 w-4" />
          </span>
          {copy.title}
        </CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-3 text-sm min-[380px]:grid-cols-2">
          <div className="min-w-0 rounded-lg border bg-muted/20 px-3 py-2.5">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {copy.email}
            </dt>
            <dd className="mt-1 break-all font-medium text-foreground">
              {email || copy.notAvailable}
            </dd>
          </div>
          <div className="min-w-0 rounded-lg border bg-muted/20 px-3 py-2.5">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {copy.joined}
            </dt>
            <dd className="mt-1 font-medium text-foreground">
              {joinedDate
                ? formatLocalizedDate(joinedDate, locale)
                : copy.notAvailable}
            </dd>
          </div>
          <div className="min-w-0 rounded-lg border bg-muted/20 px-3 py-2.5 min-[380px]:col-span-2">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {copy.timezone}
            </dt>
            <dd className="mt-1 flex flex-col gap-2 font-medium text-foreground sm:flex-row sm:items-center sm:justify-between">
              <span className="break-all">{timezone || copy.notAvailable}</span>
              {userId && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label={copy.timezone}
                    value={selectedTz}
                    disabled={isSavingTz}
                    onChange={(e) => {
                      const next = e.target.value
                      setSelectedTz(next)
                      void handleTimezoneSave(next)
                    }}
                    className="h-9 rounded-lg border bg-background px-2.5 text-xs font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {timezoneOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </dd>
          </div>
        </dl>

        <button
          type="button"
          onClick={() => {
            triggerHaptic("light")
            void signOut({ callbackUrl: "/signin" })
          }}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-2 text-sm font-semibold text-destructive transition-[background-color,transform] duration-150 hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98] motion-reduce:transform-none sm:w-auto"
        >
          <Icons.signout aria-hidden="true" className="h-4 w-4" />
          {format(copy.signOut, { email: email || copy.notAvailable })}
        </button>
      </CardContent>
    </Card>
  )
}
