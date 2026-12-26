"use client"

import * as React from "react"
import Link from "next/link"
import { TodayItemDTO } from "@/types"

import {
  CheckInMutationConflictError,
  isStaleCheckInConflict,
  throwIfCheckInConflict,
} from "@/lib/api/checkin-error"
import {
  getOrCreateClientMutation,
  type ClientMutationKey,
} from "@/lib/api/client-mutation-id"
import { fetchWithNetworkRetry } from "@/lib/api/fetch"
import { NetworkRequestError } from "@/lib/api/fetch-error"
import { deriveHabitCheckIn, getHabitRecordingUnit } from "@/lib/domain/checkin"
import {
  checkInPatch,
  clearCheckInPatch,
  DashboardMutationConflictError,
  isTodoCompleted,
  type MutateDashboardItem,
} from "@/lib/domain/dashboard"
import { addCalendarDays, getBrowserToday } from "@/lib/domain/date"
import { triggerHaptic } from "@/lib/haptics"
import {
  formatLocalizedDate,
  formatLocalizedUnit,
  formatStructuredCheckInAction,
  useI18n,
} from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { getSafeExternalUrl } from "@/lib/validations/common"
import { buttonVariants } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ToastAction } from "@/components/ui/toast"
import { toast } from "@/components/ui/use-toast"
import { getItemIconKey, IconKeys, Icons } from "@/components/icons"

const CHECK_IN_REQUEST_OPTIONS = { timeoutMs: 5_000 }

interface HabitItemProps {
  item: TodayItemDTO
  onOpenRecord: (item: TodayItemDTO, source?: HTMLElement | null) => void
  onRefresh: () => void | Promise<boolean>
  onMutate?: MutateDashboardItem
  isPending?: boolean
  dateStr?: string
  /** When true, list is in low/rest energy mode — P0 items get extra visual weight */
  isLowEnergyMode?: boolean
  onCheckInLaunch?: (
    itemId: string,
    sourceEl: HTMLElement | null,
    iconKey: IconKeys
  ) => void
  onCheckInUndo?: (itemId: string) => void
  flipId?: string
  getRemoveFocusFallback?: () => HTMLElement | null
}

function hasRichCheckInDetails(item: TodayItemDTO): boolean {
  const c = item.todayCheckIn
  if (!c) return false
  if (c.notes?.trim() || c.nextIntent?.trim() || c.restReasonTag?.trim()) {
    return true
  }
  if (
    item.unitType !== "BINARY" &&
    typeof c.actualAmount === "number" &&
    typeof item.targetAmount === "number" &&
    item.targetAmount > 0 &&
    c.actualAmount !== item.targetAmount
  ) {
    return true
  }
  return false
}

function getDomainFromUrl(url: string): string {
  try {
    const parsed = new URL(url.startsWith("http") ? url : `https://${url}`)
    return parsed.hostname.replace(/^www\./, "")
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0] || url
  }
}

function restoreTriggerFocusAfterMutation(trigger: HTMLElement | null) {
  if (!trigger) return

  const restore = () => {
    const activeElement = document.activeElement
    if (
      activeElement &&
      activeElement !== document.body &&
      activeElement !== document.documentElement
    ) {
      return
    }
    if (trigger.isConnected) {
      trigger.focus({ preventScroll: true })
      return
    }
  }

  window.requestAnimationFrame(restore)
}

function getPostRemovalFocusTarget(
  row: HTMLElement | null,
  stableFallback: HTMLElement | null
): HTMLElement | null {
  const parent = row?.parentElement
  const section = row?.closest<HTMLElement>("section") ?? parent ?? null
  if (!row || !parent) return stableFallback ?? section

  const rows = Array.from(parent.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.tagName === "ARTICLE"
  )
  const index = rows.indexOf(row)
  const adjacentRow = rows[index + 1] ?? rows[index - 1]
  return (
    adjacentRow?.querySelector<HTMLElement>(
      'a[href^="/items/"], button:not([disabled]), [tabindex="0"]'
    ) ??
    adjacentRow ??
    stableFallback ??
    section
  )
}

function focusAfterRemoval(
  preferred: HTMLElement | null,
  fallback: HTMLElement | null
) {
  window.setTimeout(() => {
    const target =
      preferred?.isConnected === true
        ? preferred
        : fallback?.isConnected === true
          ? fallback
          : null
    target?.focus({ preventScroll: true })
  }, 0)
}

export const HabitItem = React.memo(function HabitItem({
  item,
  onOpenRecord,
  onRefresh,
  onMutate,
  isPending = false,
  dateStr,
  isLowEnergyMode = false,
  onCheckInLaunch,
  onCheckInUndo,
  flipId,
  getRemoveFocusFallback,
}: HabitItemProps) {
  const { dict, format, locale } = useI18n()
  const [isSaving, setIsLoading] = React.useState(false)
  const [isCheckHovered, setIsCheckHovered] = React.useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false)
  const iconBadgeRef = React.useRef<HTMLDivElement>(null)
  const articleRef = React.useRef<HTMLElement>(null)
  const menuTriggerRef = React.useRef<HTMLButtonElement>(null)
  const quitMutationInFlight = React.useRef(false)
  const habitMutationInFlight = React.useRef(false)
  const todoMutationInFlight = React.useRef(false)
  const quickCheckInKeyRef = React.useRef<ClientMutationKey | null>(null)
  const quickDeleteKeyRef = React.useRef<ClientMutationKey | null>(null)
  const restoreCheckInKeyRef = React.useRef<ClientMutationKey | null>(null)
  const quitStatusKeyRef = React.useRef<ClientMutationKey | null>(null)
  const todoStatusKeyRef = React.useRef<ClientMutationKey | null>(null)
  const isLoading = isSaving || isPending
  const todoCompleted = isTodoCompleted(item)
  const mutate: MutateDashboardItem =
    onMutate ||
    (async (_item, _optimistic, save) => {
      await save()
      onRefresh()
    })
  const isCheckedIn = !!item.todayCheckIn
  const opensRecordReview = isCheckedIn && hasRichCheckInDetails(item)
  const recordingUnit =
    item.type === "HABIT" ? getHabitRecordingUnit(item, locale) : null
  const isQuantifiedHabit =
    recordingUnit !== null && recordingUnit.unitType !== "BINARY"
  const checkInStatus = item.todayCheckIn?.status
  const actualEnergy = item.todayCheckIn?.actualEnergy
  const iconKey = getItemIconKey(item)
  const ItemIcon = Icons[iconKey] || Icons.sun

  const primaryToolLink =
    item.recommendedTool ||
    (item.toolLinks && item.toolLinks.length > 0 ? item.toolLinks[0] : null)
  const safePrimaryToolUrl = getSafeExternalUrl(primaryToolLink?.url)

  const toolDomain = primaryToolLink?.url
    ? getDomainFromUrl(primaryToolLink.url)
    : ""
  const toolTooltip = primaryToolLink
    ? primaryToolLink.title && primaryToolLink.title !== toolDomain
      ? `${primaryToolLink.title} (${toolDomain})`
      : toolDomain
    : ""
  const toolAriaLabel = primaryToolLink
    ? format(dict.dashboard.habitItem.openExternalLinkAria, {
        domain: toolDomain,
      })
    : ""

  const streakCount =
    item.type === "QUIT_HABIT"
      ? item.maintainedDays ?? item.actionStreak ?? 0
      : item.rhythmStreak ?? item.actionStreak ?? 0

  const notifyDateChanged = async () => {
    const refreshed = await onRefresh()
    toast({
      title: dict.common.notifications.dateChangedTitle,
      description:
        refreshed === false
          ? dict.common.notifications.dateChangedRefreshFailed
          : dict.common.notifications.dateChangedDescription,
      action:
        refreshed === false ? (
          <ToastAction
            altText={dict.dashboard.habitItem.retryRefresh}
            onClick={() => {
              void onRefresh()
            }}
          >
            {dict.dashboard.habitItem.retryRefresh}
          </ToastAction>
        ) : undefined,
    })
  }

  // One-tap check-in or safe one-tap undo for HABIT
  const handleQuickHabitToggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setIsCheckHovered(false)
    if (habitMutationInFlight.current || isLoading) return

    if (opensRecordReview) {
      triggerHaptic("light")
      onOpenRecord(item, e.currentTarget as HTMLElement)
      return
    }

    const trigger = e.currentTarget as HTMLElement
    habitMutationInFlight.current = true
    setIsLoading(true)
    const targetDate = dateStr || getBrowserToday()
    const itemCopy = dict.dashboard.habitItem

    try {
      if (isCheckedIn) {
        const previousCheckIn = item.todayCheckIn
        const expectedVersion =
          typeof previousCheckIn?.version === "number"
            ? previousCheckIn.version
            : null
        const mutation = getOrCreateClientMutation(
          quickDeleteKeyRef.current,
          JSON.stringify({
            operation: "DELETE",
            itemId: item.id,
            date: targetDate,
            expectedCheckInId: previousCheckIn?.id ?? null,
            expectedVersion,
            expectedUpdatedAt: previousCheckIn?.updatedAt ?? null,
          })
        )
        quickDeleteKeyRef.current = mutation
        const revisionQuery = [
          previousCheckIn?.id
            ? `expectedCheckInId=${encodeURIComponent(previousCheckIn.id)}`
            : null,
          typeof previousCheckIn?.version === "number"
            ? `expectedVersion=${encodeURIComponent(String(previousCheckIn.version))}`
            : `expectedUpdatedAt=${encodeURIComponent(previousCheckIn?.updatedAt ?? "")}`,
        ]
          .filter(Boolean)
          .join("&")
        triggerHaptic("light")
        onCheckInUndo?.(item.id)
        const optimisticStreaks = {
          actionStreak: Math.max(0, (item.actionStreak ?? 1) - 1),
          rhythmStreak: Math.max(0, (item.rhythmStreak ?? 1) - 1),
        }
        await mutate(
          item,
          clearCheckInPatch(item, targetDate, optimisticStreaks),
          async () => {
            const res = await fetchWithNetworkRetry(
              `/api/items/${item.id}/checkin?date=${encodeURIComponent(
                targetDate
              )}&${revisionQuery}`,
              {
                method: "DELETE",
                headers: {
                  "Idempotency-Key": mutation.id,
                },
                keepalive: true,
              },
              CHECK_IN_REQUEST_OPTIONS
            )
            await throwIfCheckInConflict(res)
            if (!res.ok) {
              throw new Error(
                itemCopy.undoFailed || dict.common.notifications.updateFailed
              )
            }
            const { streaks, updatedAt, date } = await res.json()
            return clearCheckInPatch(
              item,
              date || targetDate,
              streaks,
              updatedAt
            )
          }
        )
        quickDeleteKeyRef.current = null

        const undoLabel = locale === "zh" ? "恢复" : "Undo"
        toast({
          title:
            locale === "zh"
              ? `已撤销「${item.title}」的今日记录`
              : `Removed today's check-in for “${item.title}”`,
          action: (
            <ToastAction
              altText={undoLabel}
              onClick={() => {
                const restoreAmount =
                  previousCheckIn?.status === "REST"
                    ? 0
                    : typeof previousCheckIn?.actualAmount === "number"
                      ? previousCheckIn.actualAmount
                      : recordingUnit?.unitType !== "BINARY"
                        ? recordingUnit?.targetAmount || 1
                        : 1
                const payload = {
                  date: targetDate,
                  expectedCheckInId: null,
                  expectedVersion: null,
                  expectedUpdatedAt: null,
                  actualAmount: restoreAmount,
                  restReasonTag: previousCheckIn?.restReasonTag || null,
                  notes: previousCheckIn?.notes || undefined,
                  nextIntent: previousCheckIn?.nextIntent || undefined,
                  locale,
                }
                const derived = deriveHabitCheckIn(
                  { ...item, ...recordingUnit },
                  payload,
                  locale
                )
                const restoreMutation = getOrCreateClientMutation(
                  restoreCheckInKeyRef.current,
                  JSON.stringify({
                    operation: "RESTORE",
                    itemId: item.id,
                    date: targetDate,
                    payload,
                  })
                )
                restoreCheckInKeyRef.current = restoreMutation
                void mutate(
                  { ...item, todayCheckIn: null },
                  checkInPatch(
                    item,
                    targetDate,
                    {
                      id: `pending-restore-${item.id}`,
                      updatedAt: new Date().toISOString(),
                      ...derived,
                    },
                    {
                      actionStreak: item.actionStreak,
                      rhythmStreak: item.rhythmStreak,
                    }
                  ),
                  async () => {
                    const res = await fetchWithNetworkRetry(
                      `/api/items/${item.id}/checkin`,
                      {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          "Idempotency-Key": restoreMutation.id,
                        },
                        body: JSON.stringify(payload),
                        keepalive: true,
                      },
                      CHECK_IN_REQUEST_OPTIONS
                    )
                    await throwIfCheckInConflict(res)
                    if (!res.ok)
                      throw new Error(dict.common.notifications.saveFailed)
                    const { streaks, date, ...checkIn } = await res.json()
                    restoreCheckInKeyRef.current = null
                    return checkInPatch(
                      item,
                      date || targetDate,
                      checkIn,
                      streaks
                    )
                  }
                )
                  .then(() => {
                    void onRefresh()
                  })
                  .catch(async (error: unknown) => {
                    if (isStaleCheckInConflict(error)) {
                      restoreCheckInKeyRef.current = null
                      await onRefresh()
                    }
                    toast({
                      title:
                        itemCopy.undoFailed ||
                        dict.common.notifications.updateFailed,
                      description: isStaleCheckInConflict(error)
                        ? itemCopy.staleUpdateConflict
                        : error instanceof CheckInMutationConflictError
                          ? locale === "zh"
                            ? "这次恢复请求与最新记录不一致，请重新整理后再试。"
                            : "This restore no longer matches the latest record. Refresh and try again."
                          : error instanceof DashboardMutationConflictError
                            ? itemCopy.updateConflict
                            : error instanceof NetworkRequestError
                              ? dict.common.notifications.networkError
                              : error instanceof Error
                                ? error.message
                                : dict.common.notifications.saveFailed,
                      variant: "destructive",
                    })
                  })
              }}
            >
              {undoLabel}
            </ToastAction>
          ),
        })
        void onRefresh()
      } else {
        triggerHaptic("light")
        const input = {
          date: targetDate,
          expectedCheckInId: null,
          expectedVersion: null,
          expectedUpdatedAt: null,
          actualAmount: 1,
          locale,
        }
        const mutation = getOrCreateClientMutation(
          quickCheckInKeyRef.current,
          JSON.stringify({ operation: "UPSERT", itemId: item.id, input })
        )
        quickCheckInKeyRef.current = mutation
        const derived = deriveHabitCheckIn(item, { actualAmount: 1 }, locale)
        const optimisticCheckIn = {
          id: `pending-${item.id}`,
          updatedAt: new Date().toISOString(),
          ...derived,
        }
        const optimisticStreaks = {
          actionStreak: (item.actionStreak ?? 0) + 1,
          rhythmStreak: (item.rhythmStreak ?? 0) + 1,
        }
        await mutate(
          item,
          checkInPatch(item, targetDate, optimisticCheckIn, optimisticStreaks),
          async () => {
            const res = await fetchWithNetworkRetry(
              `/api/items/${item.id}/checkin`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "Idempotency-Key": mutation.id,
                },
                body: JSON.stringify(input),
                keepalive: true,
              },
              CHECK_IN_REQUEST_OPTIONS
            )
            await throwIfCheckInConflict(res)
            if (!res.ok) throw new Error(dict.common.notifications.saveFailed)
            const { streaks, date, ...checkIn } = await res.json()
            return checkInPatch(item, date || targetDate, checkIn, streaks)
          }
        )
        quickCheckInKeyRef.current = null
        triggerHaptic("success")
        onCheckInLaunch?.(item.id, iconBadgeRef.current, iconKey)
        void onRefresh()
      }
    } catch (error: unknown) {
      if (
        error instanceof CheckInMutationConflictError &&
        error.code === "DATE_CHANGED"
      ) {
        quickCheckInKeyRef.current = null
        quickDeleteKeyRef.current = null
        await notifyDateChanged()
        return
      }
      if (isStaleCheckInConflict(error)) {
        quickCheckInKeyRef.current = null
        quickDeleteKeyRef.current = null
        const refreshed = await onRefresh()
        window.requestAnimationFrame(() => {
          const rows = Array.from(
            document.querySelectorAll<HTMLElement>("[data-flip-id]")
          )
          const row = rows.find((element) => element.dataset.flipId === item.id)
          const target =
            row?.querySelector<HTMLElement>("[data-record-trigger]") ??
            row ??
            getRemoveFocusFallback?.() ??
            document.getElementById("main-content")
          target?.focus({ preventScroll: true })
        })
        toast({
          title: itemCopy.staleUpdateConflict,
          description:
            refreshed === false
              ? itemCopy.staleUpdateRefreshFailed
              : itemCopy.staleUpdateRefreshSucceeded,
          variant: "destructive",
          action:
            refreshed === false ? (
              <ToastAction
                altText={itemCopy.retryRefresh}
                onClick={() => {
                  void onRefresh()
                }}
              >
                {itemCopy.retryRefresh}
              </ToastAction>
            ) : undefined,
        })
        return
      }

      const conflictDescription =
        error instanceof CheckInMutationConflictError
          ? error.code === "ITEM_NOT_EDITABLE"
            ? locale === "zh"
              ? "此事项目前无法新增或调整记录。"
              : "This item cannot be edited right now."
            : error.code === "IDEMPOTENCY_IN_PROGRESS"
              ? locale === "zh"
                ? "上一笔记录仍在处理中，请稍候再试。"
                : "The previous save is still being processed. Try again shortly."
              : locale === "zh"
                ? "这次请求与先前的保存不一致，请刷新后重试。"
                : "This request no longer matches the previous save. Refresh and try again."
          : null
      toast({
        title: isCheckedIn
          ? itemCopy.undoFailed || dict.common.notifications.updateFailed
          : dict.common.notifications.saveFailed,
        description:
          conflictDescription ??
          (error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.saveFailed),
        variant: "destructive",
      })
    } finally {
      habitMutationInFlight.current = false
      setIsLoading(false)
      restoreTriggerFocusAfterMutation(trigger)
    }
  }

  // Quit habit status
  const handleQuitStatus = async (
    status: "KEPT" | "LAPSED",
    e: React.MouseEvent
  ) => {
    e.stopPropagation()
    if (quitMutationInFlight.current || isLoading || checkInStatus === status) {
      return
    }
    const trigger = e.currentTarget as HTMLElement
    quitMutationInFlight.current = true
    setIsLoading(true)
    try {
      const expectedVersion =
        typeof item.todayCheckIn?.version === "number"
          ? item.todayCheckIn.version
          : null
      const input = {
        date: dateStr || getBrowserToday(),
        expectedCheckInId: item.todayCheckIn?.id ?? null,
        expectedVersion,
        expectedUpdatedAt: item.todayCheckIn?.updatedAt ?? null,
        status,
        locale,
      }
      const mutation = getOrCreateClientMutation(
        quitStatusKeyRef.current,
        JSON.stringify({ operation: "QUIT_STATUS", itemId: item.id, input })
      )
      quitStatusKeyRef.current = mutation
      triggerHaptic("light")
      const optimistic = {
        id: `pending-${item.id}`,
        status,
        actualEnergy: null,
      }
      await mutate(item, checkInPatch(item, dateStr, optimistic), async () => {
        const res = await fetchWithNetworkRetry(
          `/api/items/${item.id}/quit-status`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": mutation.id,
            },
            body: JSON.stringify(input),
            keepalive: true,
          },
          CHECK_IN_REQUEST_OPTIONS
        )
        await throwIfCheckInConflict(res)
        if (!res.ok) throw new Error(dict.common.notifications.saveFailed)
        const { streaks, date, ...checkIn } = await res.json()
        return checkInPatch(item, date || dateStr, checkIn, streaks)
      })
      quitStatusKeyRef.current = null
      triggerHaptic("success")
      void onRefresh()
      if (status === "KEPT") {
        onCheckInLaunch?.(item.id, iconBadgeRef.current, iconKey)
      } else {
        onCheckInUndo?.(item.id)
      }

      toast({
        title:
          status === "KEPT"
            ? dict.dashboard.habitItem.quitKeptToastTitle
            : dict.dashboard.habitItem.quitLapsedToastTitle,
        description:
          status === "KEPT"
            ? format(dict.dashboard.habitItem.quitKeptToastDesc, {
                streak: item.actionStreak + 1,
              })
            : dict.dashboard.habitItem.quitLapsedToastDesc,
      })
    } catch (error: unknown) {
      if (
        error instanceof CheckInMutationConflictError &&
        error.code === "DATE_CHANGED"
      ) {
        quitStatusKeyRef.current = null
        await notifyDateChanged()
        return
      }
      if (isStaleCheckInConflict(error)) {
        quitStatusKeyRef.current = null
        const refreshed = await onRefresh()
        window.requestAnimationFrame(() => {
          const rows = Array.from(
            document.querySelectorAll<HTMLElement>("[data-flip-id]")
          )
          const row = rows.find((element) => element.dataset.flipId === item.id)
          const target =
            row?.querySelector<HTMLElement>("button[aria-pressed]") ??
            row ??
            getRemoveFocusFallback?.() ??
            document.getElementById("main-content")
          target?.focus({ preventScroll: true })
        })
        toast({
          title: itemCopy.staleUpdateConflict,
          description:
            refreshed === false
              ? itemCopy.staleUpdateRefreshFailed
              : itemCopy.staleUpdateRefreshSucceeded,
          variant: "destructive",
          action:
            refreshed === false ? (
              <ToastAction
                altText={itemCopy.retryRefresh}
                onClick={() => {
                  void onRefresh()
                }}
              >
                {itemCopy.retryRefresh}
              </ToastAction>
            ) : undefined,
        })
        return
      }

      const conflictDescription =
        error instanceof CheckInMutationConflictError
          ? error.code === "ITEM_NOT_EDITABLE"
            ? locale === "zh"
              ? "此事项目前无法调整记录。"
              : "This item cannot be edited right now."
            : error.code === "IDEMPOTENCY_IN_PROGRESS"
              ? locale === "zh"
                ? "上一笔变更仍在处理中，请稍候再试。"
                : "The previous change is still being processed. Try again shortly."
              : locale === "zh"
                ? "这次请求与先前的保存不一致，请刷新后重试。"
                : "This request no longer matches the previous save. Refresh and try again."
          : null
      toast({
        title: dict.common.notifications.saveFailed,
        description:
          conflictDescription ??
          (error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.saveFailed),
        variant: "destructive",
      })
    } finally {
      quitMutationInFlight.current = false
      setIsLoading(false)
      restoreTriggerFocusAfterMutation(trigger)
    }
  }

  // Todo status toggle
  const handleTodoToggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (todoMutationInFlight.current || isLoading) return
    const trigger = e.currentTarget as HTMLElement
    todoMutationInFlight.current = true
    const nextStatus = todoCompleted ? "ACTIVE" : "COMPLETED"
    setIsLoading(true)
    try {
      const targetDate = dateStr || getBrowserToday()
      const recurring =
        item.todoRecurrence === "WEEKLY" || item.todoRecurrence === "MONTHLY"
      const syntheticMonthlyCheckIn =
        item.todayCheckIn?.id.startsWith("monthly-") === true
      const request = {
        status: nextStatus,
        date: targetDate,
        expectedItemStatus: item.status,
        expectedItemUpdatedAt: item.updatedAt ?? null,
        expectedCheckInId: item.todayCheckIn?.id ?? null,
        expectedCheckInVersion:
          !syntheticMonthlyCheckIn &&
          typeof item.todayCheckIn?.version === "number"
            ? item.todayCheckIn.version
            : null,
        expectedCheckInUpdatedAt: syntheticMonthlyCheckIn
          ? null
          : item.todayCheckIn?.updatedAt ?? null,
        expectedCheckInDate: item.todayCheckIn?.date ?? null,
        locale,
      }
      const mutation = getOrCreateClientMutation(
        todoStatusKeyRef.current,
        JSON.stringify({ itemId: item.id, request })
      )
      todoStatusKeyRef.current = mutation
      const optimistic: Partial<TodayItemDTO> = {
        status:
          recurring && nextStatus === "COMPLETED"
            ? ("ACTIVE" as const)
            : nextStatus,
        todayCheckIn:
          nextStatus === "COMPLETED"
            ? {
                id: `pending-${item.id}`,
                status: "COMPLETED" as const,
                actualEnergy: "NORMAL" as const,
              }
            : null,
        updatedAt: new Date().toISOString(),
      }
      await mutate(item, optimistic, async () => {
        const res = await fetchWithNetworkRetry(
          `/api/items/${item.id}/todo-status`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": mutation.id,
            },
            body: JSON.stringify(request),
          }
        )
        await throwIfCheckInConflict(res)
        if (!res.ok) throw new Error(dict.common.notifications.updateFailed)
        const updated = await res.json()
        return {
          status: updated.status,
          todayCheckIn: updated.todayCheckIn,
          updatedAt: updated.updatedAt,
        }
      })
      todoStatusKeyRef.current = null
      triggerHaptic(nextStatus === "COMPLETED" ? "success" : "light")

      toast({
        title:
          nextStatus === "COMPLETED"
            ? dict.dashboard.habitItem.todoCompletedToast
            : dict.dashboard.habitItem.todoReopenedToast,
      })
    } catch (error: unknown) {
      if (
        error instanceof CheckInMutationConflictError &&
        error.code === "DATE_CHANGED"
      ) {
        await notifyDateChanged()
        return
      }
      if (isStaleCheckInConflict(error)) {
        const refreshed = await onRefresh()
        toast({
          title: dict.dashboard.habitItem.staleUpdateConflict,
          description:
            refreshed === false
              ? dict.dashboard.habitItem.staleUpdateRefreshFailed
              : dict.dashboard.habitItem.staleUpdateRefreshSucceeded,
          variant: "destructive",
        })
        return
      }
      toast({
        title: dict.common.notifications.updateFailed,
        description:
          error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.updateFailed,
        variant: "destructive",
      })
    } finally {
      todoMutationInFlight.current = false
      setIsLoading(false)
      restoreTriggerFocusAfterMutation(trigger)
    }
  }

  // Todo Postpone (延期)
  const handlePostponeTodo = async (
    daysToAdd: number,
    event: { stopPropagation: () => void }
  ) => {
    event.stopPropagation()
    if (todoMutationInFlight.current || isLoading) return
    todoMutationInFlight.current = true
    setIsLoading(true)
    try {
      const nextDateStr = addCalendarDays(
        item.dueDate || dateStr || getBrowserToday(),
        daysToAdd
      )
      await mutate(item, { dueDate: nextDateStr }, async () => {
        const res = await fetchWithNetworkRetry(`/api/items/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dueDate: nextDateStr }),
        })
        if (!res.ok) throw new Error(dict.common.notifications.updateFailed)
        const updated = await res.json()
        return { dueDate: updated.dueDate, updatedAt: updated.updatedAt }
      })
      triggerHaptic("light")

      toast({
        title: format(dict.dashboard.habitItem.postponeToastTitle, {
          date: formatLocalizedDate(nextDateStr, locale),
        }),
        description: dict.dashboard.habitItem.postponeToastDesc,
      })
    } catch (error: unknown) {
      toast({
        title: dict.common.notifications.updateFailed,
        description:
          error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.updateFailed,
        variant: "destructive",
      })
    } finally {
      todoMutationInFlight.current = false
      setIsLoading(false)
    }
  }

  // Delete item (confirmed via in-app ConfirmDialog)
  const handleConfirmDelete = async () => {
    if (isLoading) return
    setIsLoading(true)
    const row = articleRef.current
    const section = row?.closest<HTMLElement>("section") ?? null
    const stableFallback = getRemoveFocusFallback?.() ?? null
    const focusTarget = getPostRemovalFocusTarget(row, stableFallback)
    try {
      await mutate(item, {}, async () => {
        const res = await fetchWithNetworkRetry(
          `/api/items/${item.id}`,
          { method: "DELETE" },
          { retryCount: 0 }
        )
        if (!res.ok) throw new Error(dict.common.notifications.deleteFailed)
        return null
      })
      triggerHaptic("medium")
      setDeleteDialogOpen(false)
      toast({ title: dict.common.notifications.deleteSuccess })
      focusAfterRemoval(focusTarget, stableFallback ?? section)
    } catch (error: unknown) {
      toast({
        title: dict.common.notifications.deleteFailed,
        description:
          error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.deleteFailed,
        variant: "destructive",
      })
    } finally {
      todoMutationInFlight.current = false
      setIsLoading(false)
    }
  }

  const isP0 = item.priority === "HIGH"
  const highlightP0 = isLowEnergyMode && isP0
  const completedItem =
    todoCompleted || checkInStatus === "COMPLETED" || checkInStatus === "KEPT"
  const isRestChecked = checkInStatus === "REST"
  const isLapsedChecked = checkInStatus === "LAPSED"

  const itemCopy = dict.dashboard.habitItem
  const recordLabel = format(
    isCheckedIn ? itemCopy.adjustActionAria : itemCopy.recordActionAria,
    { title: item.title }
  )

  // State tooltip label
  const stateDotLabel = opensRecordReview
    ? itemCopy.reviewLoggedHint
    : isCheckedIn
      ? isRestChecked
        ? locale === "zh"
          ? "主动休整 — 点击撤销"
          : "Rest day — tap to undo"
        : actualEnergy === "LOW"
          ? locale === "zh"
            ? "轻行动完成 — 点击撤销"
            : "Light action done — tap to undo"
          : actualEnergy === "HIGH"
            ? locale === "zh"
              ? "充沛完成 — 点击撤销"
              : "High energy done — tap to undo"
            : locale === "zh"
              ? "已完成 — 点击撤销"
              : "Done — tap to undo"
      : locale === "zh"
        ? "点击完成今日行动"
        : "Tap to complete today"

  const habitAriaLabel = opensRecordReview
    ? format(itemCopy.reviewLoggedAria, {
        title: item.title,
      })
    : isCheckedIn
      ? format(itemCopy.quickUndoAria || "撤销今日“{title}”的记录", {
          title: item.title,
        })
      : format(itemCopy.quickCompleteAria || "一键完成“{title}”", {
          title: item.title,
        })

  const goal =
    isLowEnergyMode && item.recommendedAction
      ? item.recommendedAction
      : isQuantifiedHabit
        ? format(itemCopy.targetLabel, {
            amount: recordingUnit.targetAmount,
            unit: formatLocalizedUnit(
              recordingUnit.targetAmount,
              recordingUnit.unitLabel,
              locale
            ),
          })
        : item.recommendedAction

  const recordedSummary =
    item.type === "HABIT" && isCheckedIn
      ? isRestChecked
        ? item.todayCheckIn
          ? formatStructuredCheckInAction(
              item.todayCheckIn,
              recordingUnit?.unitLabel,
              locale
            ) || itemCopy.restButton
          : itemCopy.restButton
        : isQuantifiedHabit &&
            item.todayCheckIn?.actualAmount !== null &&
            item.todayCheckIn?.actualAmount !== undefined
          ? `${item.todayCheckIn.actualAmount} ${formatLocalizedUnit(
              item.todayCheckIn.actualAmount,
              recordingUnit.unitLabel,
              locale
            )}`
          : null
      : goal
  const detailText =
    item.type === "TODO"
      ? item.dueDate
        ? `${itemCopy.duePrefix}${formatLocalizedDate(item.dueDate, locale)}`
        : null
      : item.type === "QUIT_HABIT"
        ? [
            itemCopy.quitQuestion,
            streakCount > 0
              ? format(itemCopy.streakLabel, { count: streakCount })
              : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : [
            recordedSummary,
            streakCount > 0
              ? format(itemCopy.streakLabel, { count: streakCount })
              : null,
          ]
            .filter(Boolean)
            .join(" · ")
  const contextHint = item.todayCheckIn?.nextIntent
    ? {
        label: locale === "zh" ? "明日预演：" : "Tomorrow: ",
        text: item.todayCheckIn.nextIntent,
      }
    : item.tomorrowHint
      ? {
          label: locale === "zh" ? "今日方向：" : "Today: ",
          text: item.tomorrowHint,
        }
      : null
  const detailLine = [
    detailText,
    contextHint ? `${contextHint.label}${contextHint.text}` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <>
      <article
        ref={articleRef}
        data-flip-id={flipId}
        tabIndex={-1}
        aria-busy={isLoading}
        data-completed={completedItem || undefined}
        className={cn(
          "group relative flex items-center gap-2.5 rounded-2xl px-1 py-2.5 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 sm:gap-3.5 sm:px-2.5",
          item.type === "QUIT_HABIT" && "flex-wrap sm:flex-nowrap",
          item.type === "HABIT" && "hover:bg-muted/40",
          highlightP0 && "bg-amber-500/[0.06]"
        )}
      >
        {/* Left circular icon badge (launch origin for orb flight) */}
        <div
          ref={iconBadgeRef}
          aria-hidden="true"
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all duration-200 sm:h-10 sm:w-10",
            !isCheckedIn && !todoCompleted && isCheckHovered
              ? "scale-105 bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
              : completedItem
                ? "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                : isRestChecked
                  ? "bg-violet-500/15 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
                  : isLapsedChecked
                    ? "bg-muted text-muted-foreground"
                    : "bg-muted/75 text-foreground/75"
          )}
        >
          <ItemIcon className="h-[18px] w-[18px]" />
        </div>

        {/* Center text block */}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Link
              href={`/items/${item.id}`}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "flex min-h-11 min-w-0 items-center text-[15px] font-medium leading-snug transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                completedItem || isRestChecked
                  ? "text-muted-foreground"
                  : "text-foreground"
              )}
            >
              <span className="line-clamp-2 sm:block sm:truncate sm:whitespace-nowrap">
                {item.title}
              </span>
            </Link>
            {item.priority && item.priority !== "NORMAL" && (
              <span
                className={cn(
                  "hidden shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-none sm:inline-flex",
                  isP0
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    : "bg-muted text-muted-foreground"
                )}
              >
                {isP0 ? itemCopy.priorityHigh : itemCopy.priorityLow}
              </span>
            )}
          </div>

          <div
            data-habit-detail=""
            className="flex min-h-[1.125rem] min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[13px] leading-snug text-muted-foreground"
            title={!isLoading ? detailLine || undefined : undefined}
          >
            {isLoading && item.type !== "QUIT_HABIT" && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground"
              >
                <Icons.spinner
                  aria-hidden="true"
                  className="h-3.5 w-3.5 animate-spin"
                />
                {dict.dashboard.energySelector.saving}
              </span>
            )}
            {!isLoading && detailLine && (
              <span className="min-w-0 truncate tabular-nums">
                {detailLine}
              </span>
            )}
          </div>
        </div>

        {/* Right controls */}
        <div
          className={cn(
            item.type === "QUIT_HABIT"
              ? "contents sm:flex sm:shrink-0 sm:items-center sm:gap-1"
              : "flex shrink-0 items-center gap-0.5 sm:gap-1"
          )}
          onClick={(e) => e.stopPropagation()}
        >
          {safePrimaryToolUrl && (
            <a
              href={safePrimaryToolUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={
                toolAriaLabel ||
                (locale === "zh"
                  ? `打开关联工具：${toolDomain}`
                  : `Open linked tool: ${toolDomain}`)
              }
              title={toolTooltip}
              className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline-flex"
            >
              <Icons.externalLink aria-hidden="true" className="h-4 w-4" />
            </a>
          )}

          {item.type === "HABIT" && (
            <>
              <button
                type="button"
                onClick={(event) => {
                  if (isLoading) {
                    event.preventDefault()
                    return
                  }
                  onOpenRecord(item, event.currentTarget)
                }}
                aria-label={recordLabel}
                aria-haspopup="dialog"
                aria-disabled={isLoading || undefined}
                title={recordLabel}
                data-record-trigger=""
                className={cn(
                  "min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:opacity-60",
                  isQuantifiedHabit ? "inline-flex" : "hidden sm:inline-flex",
                  isQuantifiedHabit
                    ? "bg-muted px-2.5 text-foreground hover:bg-accent"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {isQuantifiedHabit ? (
                  <>
                    <Icons.mixer
                      aria-hidden="true"
                      className="h-4 w-4 sm:hidden"
                    />
                    <span className="hidden sm:inline">
                      {isCheckedIn
                        ? itemCopy.adjustButton
                        : itemCopy.recordButton}
                    </span>
                  </>
                ) : (
                  <Icons.mixer aria-hidden="true" className="h-4 w-4" />
                )}
              </button>
              {!isQuantifiedHabit && (
                <button
                  type="button"
                  onClick={handleQuickHabitToggle}
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse" && !isCheckHovered) {
                      setIsCheckHovered(true)
                    }
                  }}
                  onPointerLeave={() => setIsCheckHovered(false)}
                  aria-label={habitAriaLabel}
                  aria-pressed={isCheckedIn}
                  title={stateDotLabel}
                  disabled={isLoading}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <span
                    className={cn(
                      "flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 transition-all duration-200",
                      isLoading
                        ? "border-muted-foreground/40 bg-muted"
                        : isRestChecked
                          ? "border-violet-600 bg-violet-600 text-white"
                          : isCheckedIn
                            ? "border-[#16A34A] bg-[#16A34A] text-white"
                            : isCheckHovered
                              ? "scale-105 border-[#16A34A]/75 bg-emerald-500/10 text-[#16A34A]"
                              : "border-muted-foreground/80 bg-transparent hover:border-muted-foreground"
                    )}
                  >
                    {isLoading ? (
                      <Icons.spinner
                        aria-hidden="true"
                        className="h-3.5 w-3.5 animate-spin text-muted-foreground"
                      />
                    ) : isRestChecked ? (
                      <Icons.rest aria-hidden="true" className="h-3.5 w-3.5" />
                    ) : isCheckedIn ? (
                      <Icons.check
                        aria-hidden="true"
                        className="h-3.5 w-3.5 stroke-[2.75]"
                      />
                    ) : isCheckHovered ? (
                      <Icons.check
                        aria-hidden="true"
                        className="h-3.5 w-3.5 stroke-[2.5] opacity-70"
                      />
                    ) : null}
                  </span>
                </button>
              )}
            </>
          )}

          {item.type === "QUIT_HABIT" && (
            <div
              role="group"
              aria-label={format(itemCopy.quitGroupAria, {
                title: item.title,
              })}
              onClick={(e) => e.stopPropagation()}
              className="order-last flex w-full flex-col items-stretch gap-1 pt-1 sm:order-none sm:w-auto sm:items-end sm:pt-0"
            >
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-1.5">
                <button
                  type="button"
                  onClick={(e) => handleQuitStatus("KEPT", e)}
                  disabled={isLoading}
                  aria-label={format(itemCopy.quitKeptAria, {
                    title: item.title,
                  })}
                  aria-pressed={checkInStatus === "KEPT"}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:min-h-10",
                    checkInStatus === "KEPT"
                      ? "border-[#15803D] bg-[#15803D] text-white"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {checkInStatus === "KEPT" && (
                    <Icons.check aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {itemCopy.quitKeptButton}
                </button>
                <button
                  type="button"
                  onClick={(e) => handleQuitStatus("LAPSED", e)}
                  disabled={isLoading}
                  aria-label={format(itemCopy.quitLapsedAria, {
                    title: item.title,
                  })}
                  aria-pressed={checkInStatus === "LAPSED"}
                  className={cn(
                    "inline-flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:min-h-10",
                    checkInStatus === "LAPSED"
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {checkInStatus === "LAPSED" && (
                    <Icons.check aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {itemCopy.quitLapsedButton}
                </button>
              </div>
              <p
                role="status"
                aria-live="polite"
                className="min-h-4 text-[11px] text-muted-foreground sm:text-right"
              >
                {isLoading
                  ? dict.dashboard.energySelector.saving
                  : checkInStatus === "KEPT"
                    ? itemCopy.quitKeptRecorded
                    : checkInStatus === "LAPSED"
                      ? itemCopy.quitLapsedRecorded
                      : ""}
              </p>
            </div>
          )}

          {item.type === "TODO" && (
            <button
              type="button"
              onClick={handleTodoToggle}
              disabled={isLoading}
              aria-label={format(
                todoCompleted
                  ? itemCopy.todoReopenAria
                  : itemCopy.todoCompleteAria,
                { title: item.title }
              )}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <span
                className={cn(
                  "flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 transition-all duration-200",
                  isLoading
                    ? "border-muted-foreground/40 bg-muted"
                    : todoCompleted
                      ? "border-[#16A34A] bg-[#16A34A] text-white"
                      : "border-muted-foreground/80 bg-transparent hover:border-muted-foreground"
                )}
              >
                {isLoading ? (
                  <Icons.spinner
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin text-muted-foreground"
                  />
                ) : todoCompleted ? (
                  <Icons.check
                    aria-hidden="true"
                    className="h-3.5 w-3.5 stroke-[2.75]"
                  />
                ) : null}
              </span>
            </button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              ref={menuTriggerRef}
              disabled={isLoading}
              aria-label={format(dict.dashboard.habitItem.moreOptionsAria, {
                title: item.title,
              })}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "h-11 w-11 rounded-full p-0 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              )}
            >
              <Icons.ellipsis className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="[&_[role=menuitem]]:min-h-11"
            >
              {item.type === "HABIT" && (
                <>
                  <DropdownMenuItem
                    disabled={isLoading}
                    onClick={() => {
                      if (!isLoading) {
                        onOpenRecord(item, menuTriggerRef.current)
                      }
                    }}
                    className="cursor-pointer font-medium"
                  >
                    {recordLabel}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem asChild>
                <Link href={`/items/${item.id}`} className="cursor-pointer">
                  {dict.dashboard.habitItem.viewDetails}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  href={`/items/${item.id}/edit`}
                  className="cursor-pointer"
                >
                  {dict.dashboard.habitItem.editSettings}
                </Link>
              </DropdownMenuItem>

              {item.toolLinks.some((link) => getSafeExternalUrl(link.url)) && (
                <>
                  <DropdownMenuSeparator />
                  {item.toolLinks.map((link, i) => {
                    const safeUrl = getSafeExternalUrl(link.url)
                    if (!safeUrl) return null
                    return (
                      <DropdownMenuItem key={i} asChild>
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="cursor-pointer"
                        >
                          <span>{link.title}</span>
                          <Icons.externalLink className="ml-auto h-3 w-3 opacity-60" />
                        </a>
                      </DropdownMenuItem>
                    )
                  })}
                </>
              )}

              {item.type === "TODO" && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={isLoading}
                    onClick={(event) => handlePostponeTodo(1, event)}
                  >
                    {dict.dashboard.habitItem.postpone1Day}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={isLoading}
                    onClick={(event) => handlePostponeTodo(3, event)}
                  >
                    {dict.dashboard.habitItem.postpone3Days}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={isLoading}
                    onClick={(event) => handlePostponeTodo(7, event)}
                  >
                    {dict.dashboard.habitItem.postpone7Days}
                  </DropdownMenuItem>
                </>
              )}

              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={isLoading}
                onClick={() => setDeleteDialogOpen(true)}
                className="cursor-pointer text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-300"
              >
                {dict.common.actions.delete}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </article>

      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        getReturnFocus={() => menuTriggerRef.current ?? iconBadgeRef.current}
        title={format(dict.dashboard.habitItem.deleteConfirm, {
          title: item.title,
        })}
        description={
          locale === "zh"
            ? "删除后，该项目及其历史记录将从你的列表中永久移除。"
            : "Deleting this item will permanently remove it and its check-in history."
        }
        variant="destructive"
        isLoading={isLoading}
        onConfirm={handleConfirmDelete}
      />
    </>
  )
})
