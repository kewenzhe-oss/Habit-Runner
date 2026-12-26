"use client"

import * as React from "react"
import type { TodayItemDTO } from "@/types"

import {
  DashboardMutationConflictError,
  type DashboardItemPatch,
  type MutateDashboardItem,
} from "@/lib/domain/dashboard"

function applyPatch(
  items: TodayItemDTO[],
  id: string,
  patch: DashboardItemPatch
) {
  return patch === null
    ? items.filter((item) => item.id !== id)
    : items.map((item) => (item.id === id ? { ...item, ...patch } : item))
}

function timestampVersion(item: TodayItemDTO) {
  return Math.max(
    Date.parse(item.updatedAt || "") || 0,
    Date.parse(item.todayCheckIn?.updatedAt || "") || 0
  )
}

function isIncomingOlder(incoming: TodayItemDTO, saved: TodayItemDTO): boolean {
  const incomingCheckInVersion = incoming.todayCheckIn?.version
  const savedCheckInVersion = saved.todayCheckIn?.version
  if (
    typeof incomingCheckInVersion === "number" &&
    typeof savedCheckInVersion === "number"
  ) {
    return incomingCheckInVersion < savedCheckInVersion
  }
  return timestampVersion(incoming) < timestampVersion(saved)
}

type PendingMutation = {
  optimistic: DashboardItemPatch
  rollback: DashboardItemPatch
  save: () => Promise<DashboardItemPatch>
  promise: Promise<void>
}

function createRollbackPatch(
  item: TodayItemDTO,
  optimistic: DashboardItemPatch
): DashboardItemPatch {
  if (optimistic === null) return null
  return Object.fromEntries(
    Object.keys(optimistic).map((key) => [
      key,
      (item as Record<string, unknown>)[key],
    ])
  ) as Partial<TodayItemDTO>
}

/** Keep mutations in the list so sorting or filtering cannot lose pending state. */
export function useDashboardItems(
  initialItems: TodayItemDTO[],
  initialDate?: string
) {
  const [items, setItems] = React.useState(initialItems)
  const [pendingIds, setPendingIds] = React.useState<Set<string>>(new Set())
  const pending = React.useRef(new Map<string, PendingMutation>())
  const activeDateRef = React.useRef(initialDate)
  const committed = React.useRef(
    new Map<string, { patch: DashboardItemPatch; saved: TodayItemDTO }>()
  )

  const replaceItems = React.useCallback(
    (incoming: TodayItemDTO[], incomingDate?: string) => {
      if (incomingDate && incomingDate !== activeDateRef.current) {
        activeDateRef.current = incomingDate
        committed.current.clear()
      }

      let nextItems = incoming
      committed.current.forEach((saved, id) => {
        const incomingItem = incoming.find((row) => row.id === id)
        if (
          incomingItem &&
          (saved.patch === null || isIncomingOlder(incomingItem, saved.saved))
        ) {
          nextItems = applyPatch(nextItems, id, saved.patch)
        } else {
          committed.current.delete(id)
        }
      })
      pending.current.forEach((mutation, id) => {
        nextItems = applyPatch(nextItems, id, mutation.optimistic)
      })
      setItems(nextItems)
    },
    []
  )

  React.useEffect(() => {
    replaceItems(initialItems, initialDate)
  }, [initialDate, initialItems, replaceItems])

  const mutateItem: MutateDashboardItem = React.useCallback(
    (item, optimistic, save) => {
      const existing = pending.current.get(item.id)
      if (existing) {
        if (existing.save === save) return existing.promise
        return Promise.reject(new DashboardMutationConflictError())
      }

      const pendingMutation: PendingMutation = {
        optimistic,
        rollback: createRollbackPatch(item, optimistic),
        save,
        promise: Promise.resolve(),
      }
      pending.current.set(item.id, pendingMutation)
      setPendingIds(new Set(pending.current.keys()))
      setItems((current) => applyPatch(current, item.id, optimistic))

      pendingMutation.promise = (async () => {
        try {
          const result = await save()
          const previous = committed.current.get(item.id)?.patch
          const saved =
            result === null
              ? item
              : {
                  ...item,
                  ...result,
                }
          committed.current.set(item.id, {
            patch: result === null ? null : { ...previous, ...result },
            saved,
          })
          setItems((current) => applyPatch(current, item.id, result))
        } catch (error) {
          setItems((current) => {
            if (!current.some((row) => row.id === item.id)) {
              return [...current, item]
            }
            return applyPatch(current, item.id, pendingMutation.rollback)
          })
          throw error
        } finally {
          pending.current.delete(item.id)
          setPendingIds(new Set(pending.current.keys()))
        }
      })()

      return pendingMutation.promise
    },
    []
  )

  return { items, pendingIds, mutateItem, setItems: replaceItems }
}
