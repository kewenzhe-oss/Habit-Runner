"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ItemDetailDTO } from "@/types"

import {
  CheckInMutationConflictError,
  isStaleCheckInConflict,
  throwIfCheckInConflict,
} from "@/lib/api/checkin-error"
import {
  getOrCreateClientMutation,
  type ClientMutationKey,
} from "@/lib/api/client-mutation-id"
import { categoryLabel as localizeCategory } from "@/lib/category-label"
import {
  formatDateInTimeZone,
  getBrowserToday,
  getCalendarWeekDates,
} from "@/lib/domain/date"
import { formatLocalizedDate, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { getSafeExternalUrl } from "@/lib/validations/common"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"
import { DashboardHeader } from "@/components/pages/dashboard/dashboard-header"

interface TodoDetailViewProps {
  item: ItemDetailDTO
  todayStr?: string
  timeZone?: string
}

export function TodoDetailView({
  item,
  todayStr = getBrowserToday(),
  timeZone = "UTC",
}: TodoDetailViewProps) {
  const { dict, locale, format } = useI18n()
  const router = useRouter()
  const completedInCurrentPeriod = React.useMemo(() => {
    if (item.status === "COMPLETED") return true
    if (item.todoRecurrence === "WEEKLY") {
      const weekDates = getCalendarWeekDates(todayStr)
      return Boolean(
        item.checkIns?.some(
          (checkIn) =>
            checkIn.status === "COMPLETED" &&
            checkIn.date >= weekDates[0] &&
            checkIn.date <= weekDates[6]
        )
      )
    }
    if (item.todoRecurrence === "MONTHLY") {
      return Boolean(
        item.checkIns?.some(
          (checkIn) =>
            checkIn.status === "COMPLETED" &&
            checkIn.date.startsWith(todayStr.slice(0, 7))
        )
      )
    }
    return false
  }, [item.checkIns, item.status, item.todoRecurrence, todayStr])
  const [isCompleted, setIsCompleted] = React.useState(completedInCurrentPeriod)
  const [isLoading, setIsLoading] = React.useState(false)
  const statusMutationRef = React.useRef<ClientMutationKey | null>(null)

  React.useEffect(() => {
    setIsCompleted(completedInCurrentPeriod)
  }, [completedInCurrentPeriod])

  const isOverdue = !isCompleted && item.dueDate && item.dueDate < todayStr

  const handleToggleStatus = async () => {
    if (isLoading) return
    setIsLoading(true)
    const nextStatus = isCompleted ? "ACTIVE" : "COMPLETED"
    const currentCompletion = item.checkIns?.find((checkIn) => {
      if (checkIn.status !== "COMPLETED") return false
      if (item.todoRecurrence === "WEEKLY") {
        const weekDates = getCalendarWeekDates(todayStr)
        return checkIn.date >= weekDates[0] && checkIn.date <= weekDates[6]
      }
      if (item.todoRecurrence === "MONTHLY") {
        return checkIn.date.startsWith(todayStr.slice(0, 7))
      }
      return checkIn.date === todayStr
    })
    const request = {
      status: nextStatus,
      date: todayStr,
      expectedItemStatus: item.status,
      expectedItemUpdatedAt: item.updatedAt.toISOString(),
      expectedCheckInId: currentCompletion?.id ?? null,
      expectedCheckInVersion: currentCompletion?.version ?? null,
      expectedCheckInUpdatedAt:
        currentCompletion?.updatedAt.toISOString() ?? null,
      expectedCheckInDate: currentCompletion?.date ?? null,
      locale,
    }
    const mutation = getOrCreateClientMutation(
      statusMutationRef.current,
      JSON.stringify({ itemId: item.id, request })
    )
    statusMutationRef.current = mutation
    try {
      const res = await fetch(`/api/items/${item.id}/todo-status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": mutation.id,
        },
        body: JSON.stringify(request),
      })
      await throwIfCheckInConflict(res)
      if (!res.ok) throw new Error("Failed to update status")
      const result = (await res.json()) as { todayCheckIn?: unknown }
      statusMutationRef.current = null
      setIsCompleted(Boolean(result.todayCheckIn))
      toast({
        title: isCompleted
          ? locale === "zh"
            ? "已重新设为待办"
            : "Task marked as active"
          : locale === "zh"
            ? "待办已办结"
            : "Task completed!",
      })
      router.refresh()
    } catch (error: unknown) {
      toast({
        title:
          error instanceof CheckInMutationConflictError &&
          error.code === "DATE_CHANGED"
            ? dict.common.notifications.dateChangedTitle
            : isStaleCheckInConflict(error)
              ? locale === "zh"
                ? "这条待办已在其他页面更新"
                : "This task changed in another view"
              : dict.common.notifications.updateFailed,
        description:
          error instanceof CheckInMutationConflictError &&
          error.code === "DATE_CHANGED"
            ? dict.common.notifications.dateChangedDescription
            : isStaleCheckInConflict(error)
              ? locale === "zh"
                ? "已载入最新状态，请确认后再试。"
                : "The latest state was loaded. Review it and try again."
              : undefined,
        variant: "destructive",
      })
      if (error instanceof CheckInMutationConflictError) {
        router.refresh()
      }
    } finally {
      setIsLoading(false)
    }
  }

  const categoryLabel =
    (item.category && item.customCategory === item.category.name
      ? localizeCategory(item.category, locale)
      : item.customCategory) || item.layer

  return (
    <div className="space-y-6">
      {/* Header */}
      <DashboardHeader
        heading={item.title}
        text={
          item.whyPrompt ||
          (locale === "zh" ? "单次待办事项" : "Single Action Task")
        }
      >
        <div className="flex items-center gap-2">
          <Link
            href={`/items/${item.id}/edit`}
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "gap-1"
            )}
          >
            <Icons.settings className="h-3.5 w-3.5" />
            <span>{dict.item.detail.configureButton}</span>
          </Link>
        </div>
      </DashboardHeader>

      {/* Task Status & Metadata Card */}
      <Card className="border-border/80 p-5 shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Status Badge */}
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                  isCompleted
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : isOverdue
                      ? "bg-red-500/15 text-red-700 dark:text-red-300"
                      : "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    isCompleted
                      ? "bg-emerald-500"
                      : isOverdue
                        ? "bg-red-500"
                        : "bg-blue-500"
                  )}
                />
                <span>
                  {isCompleted
                    ? locale === "zh"
                      ? "已办结"
                      : "Completed"
                    : isOverdue
                      ? locale === "zh"
                        ? "已逾期"
                        : "Overdue"
                      : locale === "zh"
                        ? "待办中"
                        : "Pending"}
                </span>
              </span>

              {/* Category Tag */}
              {categoryLabel && (
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {categoryLabel}
                </span>
              )}
            </div>

            {/* Dates info */}
            <div className="space-y-1 text-xs text-muted-foreground">
              {item.dueDate && (
                <p>
                  <span className="font-medium text-foreground">
                    {locale === "zh" ? "截止日期：" : "Due Date: "}
                  </span>
                  <span
                    className={cn(
                      isOverdue &&
                        "font-semibold text-red-600 dark:text-red-400"
                    )}
                  >
                    {formatLocalizedDate(item.dueDate, locale)}
                  </span>
                </p>
              )}
              <p>
                <span className="font-medium text-foreground">
                  {locale === "zh" ? "创建时间：" : "Created At: "}
                </span>
                {formatLocalizedDate(
                  formatDateInTimeZone(item.createdAt, timeZone),
                  locale
                )}
              </p>
            </div>
          </div>

          {/* Toggle Action Button */}
          <button
            type="button"
            onClick={handleToggleStatus}
            disabled={isLoading}
            className={cn(
              buttonVariants({
                variant: isCompleted ? "outline" : "default",
                size: "sm",
              }),
              "gap-1.5 self-start sm:self-auto"
            )}
          >
            <Icons.check className="h-4 w-4" />
            <span>
              {isCompleted
                ? locale === "zh"
                  ? "重新设为待办"
                  : "Mark as Active"
                : locale === "zh"
                  ? "标记为已办结"
                  : "Mark as Completed"}
            </span>
          </button>
        </div>
      </Card>

      {/* Connected Tools */}
      {item.toolLinks.length > 0 && (
        <Card className="p-4">
          <CardHeader className="p-0 pb-3">
            <CardTitle className="text-sm font-semibold tracking-tight">
              {dict.item.detail.connectedToolsTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="flex flex-wrap gap-2.5">
              {item.toolLinks.map((tool) => {
                const safeUrl = getSafeExternalUrl(tool.url)
                if (!safeUrl) return null
                return (
                  <a
                    key={tool.id}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-2 text-xs font-medium text-primary shadow-sm hover:bg-muted"
                  >
                    <span>{tool.title}</span>
                    <Icons.externalLink className="h-3 w-3" />
                  </a>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* CheckIns / Completion Log */}
      {item.checkIns && item.checkIns.length > 0 && (
        <Card className="p-4">
          <CardHeader className="p-0 pb-3">
            <CardTitle className="text-sm font-semibold tracking-tight">
              {dict.item.detail.historyTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border/60 rounded-lg border">
              {item.checkIns.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between p-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <span className="font-medium text-foreground">
                      {formatLocalizedDate(c.date, locale)}
                    </span>
                    <p className="text-[11px] text-muted-foreground">
                      {locale === "zh" ? "已完成" : "Completed"}
                    </p>
                  </div>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {locale === "zh" ? "办结" : "Completed"}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
