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
  isProvisionalCheckIn,
  isTodoCompleted,
  type MutateDashboardItem,
} from "@/lib/domain/dashboard"
import { addCalendarDays, getBrowserToday } from "@/lib/domain/date"
import { triggerHaptic } from "@/lib/haptics"
import { formatLocalizedDate, formatLocalizedUnit, useI18n } from "@/lib/i18n"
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
import { Icons } from "@/components/icons"

const CHECK_IN_REQUEST_OPTIONS = { timeoutMs: 5_000 }

interface HabitItemProps {
  item: TodayItemDTO
  onOpenRecord: (item: TodayItemDTO, source?: HTMLElement | null) => void
  onRefresh: () => void | Promise<boolean>
  onSaveRefresh?: () => void | Promise<boolean>
  onMutate?: MutateDashboardItem
  isPending?: boolean
  dateStr?: string
  /** In low or rest energy mode, show the shorter recommended action. */
  isLowEnergyMode?: boolean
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
      '[data-row-action], a[href^="/items/"], button:not([disabled]), [tabindex="0"]'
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
  onSaveRefresh = onRefresh,
  onMutate,
  isPending = false,
  dateStr,
  isLowEnergyMode = false,
  flipId,
  getRemoveFocusFallback,
}: HabitItemProps) {
  const { dict, format, locale } = useI18n()
  const detailId = React.useId()
  const [isSaving, setIsLoading] = React.useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false)
  const articleRef = React.useRef<HTMLElement>(null)
  const menuTriggerRef = React.useRef<HTMLButtonElement>(null)
  const menuDialogOpening = React.useRef(false)
  const quitMutationInFlight = React.useRef(false)
  const habitMutationInFlight = React.useRef(false)
  const todoMutationInFlight = React.useRef(false)
  const quickCheckInKeyRef = React.useRef<ClientMutationKey | null>(null)
  const quickDeleteKeyRef = React.useRef<ClientMutationKey | null>(null)
  const restoreCheckInKeyRef = React.useRef<ClientMutationKey | null>(null)
  const quitStatusKeyRef = React.useRef<ClientMutationKey | null>(null)
  const todoStatusKeyRef = React.useRef<ClientMutationKey | null>(null)
  const isLoading = isSaving || isPending
  const isProvisional = isProvisionalCheckIn(item)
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
    if (habitMutationInFlight.current || isLoading) return

    if (opensRecordReview) {
      triggerHaptic("light")
      onOpenRecord(item, e.currentTarget as HTMLElement)
      return
    }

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
                    void onSaveRefresh()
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
        void onSaveRefresh()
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
        void onSaveRefresh()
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
      void onSaveRefresh()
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
    }
  }

  // Todo status toggle
  const handleTodoToggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (todoMutationInFlight.current || isLoading) return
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

  const completedItem =
    todoCompleted || checkInStatus === "COMPLETED" || checkInStatus === "KEPT"
  const isRestChecked = checkInStatus === "REST"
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

  const amount = item.todayCheckIn?.actualAmount
  const detailText =
    item.type === "TODO"
      ? item.dueDate
        ? `${itemCopy.duePrefix}${formatLocalizedDate(item.dueDate, locale)}`
        : null
      : item.type === "QUIT_HABIT"
        ? null
        : isRestChecked
          ? itemCopy.restButton
          : isQuantifiedHabit && typeof amount === "number"
            ? `${amount} ${formatLocalizedUnit(amount, recordingUnit.unitLabel, locale)}`
            : !isCheckedIn
              ? goal === item.title
                ? null
                : goal
              : null
  const isDue =
    item.type === "TODO" &&
    !todoCompleted &&
    Boolean(item.dueDate && item.dueDate <= (dateStr || getBrowserToday()))
  const opensDialog = isQuantifiedHabit || opensRecordReview
  const primaryLabel =
    item.type === "TODO"
      ? format(
          todoCompleted ? itemCopy.todoReopenAria : itemCopy.todoCompleteAria,
          { title: item.title }
        )
      : isQuantifiedHabit
        ? recordLabel
        : habitAriaLabel

  const rowTitle = (
    <span className="habit-row-title min-w-0 text-ui-body font-medium [overflow-wrap:anywhere]">
      {item.title}
    </span>
  )

  return (
    <>
      <article
        ref={articleRef}
        data-flip-id={flipId}
        tabIndex={-1}
        aria-busy={isLoading}
        data-completed={completedItem || undefined}
        className="habit-row focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {item.type === "QUIT_HABIT" ? (
          <div className="flex min-h-14 min-w-0 items-center gap-2 px-3 sm:px-4">
            <Link
              data-row-action=""
              href={`/items/${item.id}`}
              className="flex min-h-11 min-w-0 flex-1 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {rowTitle}
            </Link>
            <div
              role="group"
              aria-label={format(itemCopy.quitGroupAria, {
                title: item.title,
              })}
              aria-busy={isLoading || undefined}
              onClick={(e) => e.stopPropagation()}
              className="ml-auto flex shrink-0 items-center"
            >
              <button
                type="button"
                onClick={(e) => handleQuitStatus("KEPT", e)}
                aria-disabled={isLoading || undefined}
                aria-label={format(itemCopy.quitKeptAria, {
                  title: item.title,
                })}
                aria-pressed={checkInStatus === "KEPT"}
                className={cn(
                  "inline-flex min-h-11 items-center justify-center rounded-md px-1.5 transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-70 motion-reduce:transition-none",
                  checkInStatus === "KEPT"
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="inline-flex h-8 items-center gap-1 whitespace-nowrap text-xs">
                  {checkInStatus === "KEPT" &&
                    (isLoading ? (
                      <Icons.spinner
                        aria-hidden="true"
                        className="size-3.5 animate-spin text-state-complete-solid"
                      />
                    ) : (
                      <Icons.check
                        aria-hidden="true"
                        className="size-3.5 text-state-complete-solid"
                      />
                    ))}
                  {itemCopy.quitKeptButton}
                </span>
              </button>
              <span
                aria-hidden="true"
                className="h-3 w-px shrink-0 bg-border"
              />
              <button
                type="button"
                onClick={(e) => handleQuitStatus("LAPSED", e)}
                aria-disabled={isLoading || undefined}
                aria-label={format(itemCopy.quitLapsedAria, {
                  title: item.title,
                })}
                aria-pressed={checkInStatus === "LAPSED"}
                className={cn(
                  "inline-flex min-h-11 items-center justify-center rounded-md px-1.5 transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:opacity-70 motion-reduce:transition-none",
                  checkInStatus === "LAPSED"
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="inline-flex h-8 items-center gap-1 whitespace-nowrap text-xs">
                  {checkInStatus === "LAPSED" &&
                    (isLoading ? (
                      <Icons.spinner
                        aria-hidden="true"
                        className="size-3.5 animate-spin text-state-complete-solid"
                      />
                    ) : (
                      <Icons.check
                        aria-hidden="true"
                        className="size-3.5 text-state-complete-solid"
                      />
                    ))}
                  {itemCopy.quitLapsedButton}
                </span>
              </button>
            </div>
            <p role="status" aria-live="polite" className="sr-only">
              {isLoading
                ? dict.dashboard.energySelector.saving
                : checkInStatus === "KEPT"
                  ? itemCopy.quitKeptRecorded
                  : checkInStatus === "LAPSED"
                    ? itemCopy.quitLapsedRecorded
                    : ""}
            </p>
          </div>
        ) : (
          <button
            type="button"
            data-row-action=""
            data-record-trigger={opensDialog ? "" : undefined}
            aria-label={primaryLabel}
            aria-describedby={detailText ? detailId : undefined}
            aria-haspopup={opensDialog ? "dialog" : undefined}
            aria-pressed={
              opensDialog
                ? undefined
                : item.type === "TODO"
                  ? todoCompleted
                  : isCheckedIn
            }
            aria-disabled={isLoading || undefined}
            title={
              item.type === "HABIT" && !isQuantifiedHabit
                ? stateDotLabel
                : undefined
            }
            onClick={
              item.type === "TODO"
                ? handleTodoToggle
                : isQuantifiedHabit
                  ? (event) => {
                      if (!isLoading) onOpenRecord(item, event.currentTarget)
                    }
                  : handleQuickHabitToggle
            }
            className="habit-row-primary rounded-md transition-colors duration-100 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:bg-muted motion-reduce:transition-none"
          >
            {rowTitle}
            <span
              id={detailId}
              data-habit-detail=""
              className={cn(
                "habit-row-detail min-w-0 text-ui-meta tabular-nums text-muted-foreground [overflow-wrap:anywhere]",
                item.type === "HABIT" &&
                  isCheckedIn &&
                  "font-medium text-foreground"
              )}
            >
              {detailText && (
                <span
                  className={cn(
                    isDue &&
                      "rounded bg-state-complete/10 px-1.5 py-0.5 font-medium text-state-complete-ink"
                  )}
                >
                  {detailText}
                </span>
              )}
            </span>
            <span
              aria-hidden="true"
              className={cn(
                "habit-row-indicator grid size-6 place-items-center rounded-full",
                !opensDialog && "border",
                isLoading && !opensDialog && "border-dashed",
                isRestChecked
                  ? "text-state-rest-ink"
                  : completedItem
                    ? opensDialog
                      ? "text-state-complete-ink"
                      : "border-state-complete-solid bg-state-complete-solid text-state-complete-foreground"
                    : "border-muted-foreground/75 text-muted-foreground",
                isProvisional && "animate-habit-check"
              )}
            >
              {isRestChecked ? (
                <Icons.rest className="size-4" />
              ) : completedItem ? (
                <Icons.check className="size-4" />
              ) : opensDialog ? (
                <Icons.next className="size-4" />
              ) : null}
            </span>
          </button>
        )}

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            ref={menuTriggerRef}
            disabled={isLoading}
            aria-label={format(dict.dashboard.habitItem.moreOptionsAria, {
              title: item.title,
            })}
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "habit-row-menu h-11 w-11 rounded-full p-0 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            )}
          >
            <Icons.ellipsis className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="[&_[role=menuitem]]:min-h-11"
            onCloseAutoFocus={(event) => {
              if (menuDialogOpening.current) {
                event.preventDefault()
                menuDialogOpening.current = false
              }
            }}
          >
            {item.type === "HABIT" && !isQuantifiedHabit && (
              <>
                <DropdownMenuItem
                  disabled={isLoading}
                  onSelect={() => {
                    if (!isLoading) {
                      menuDialogOpening.current = true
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
              <Link href={`/items/${item.id}/edit`} className="cursor-pointer">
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
              onSelect={() => {
                menuDialogOpening.current = true
                setDeleteDialogOpen(true)
              }}
              className="cursor-pointer text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-300"
            >
              {dict.common.actions.delete}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {isLoading && item.type !== "QUIT_HABIT" && (
          <span role="status" className="sr-only">
            {dict.dashboard.energySelector.saving}
          </span>
        )}
      </article>

      <ConfirmDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        getReturnFocus={() => menuTriggerRef.current ?? articleRef.current}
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
