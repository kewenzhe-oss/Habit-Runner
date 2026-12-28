"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { fetchWithNetworkRetry } from "@/lib/api/fetch"
import { categoryLabel } from "@/lib/category-label"
import {
  isHabitInTodayFocus,
  isHabitRecordedForToday,
  isTodoCompleted,
  recommendForEnergy,
} from "@/lib/domain/dashboard"
import { getBrowserToday } from "@/lib/domain/date"
import { useI18n } from "@/lib/i18n"
import type { QuoteItem } from "@/lib/quotes"
import { useDashboardItems } from "@/hooks/use-dashboard-items"
import { useLocalMigration } from "@/hooks/use-local-migration"
import { dismissToast } from "@/components/ui/use-toast"
import { QuickAddContext } from "@/components/dashboard/quick-add-provider"
import { Icons } from "@/components/icons"
import { LocalMigrationBanner } from "@/components/migration/local-migration-banner"

import { DailyFuel } from "./daily-fuel"
import { HabitItem } from "./habit-item"
import {
  CompletedTodosSection,
  DashboardCategoryOption,
  LowEnergyBanner,
  partitionDashboardItems,
} from "./habit-list-sections"
import { TodayCompassCard } from "./today-compass-card"

const RecordActionModal = dynamic(
  () => import("./record-action-modal").then((mod) => mod.RecordActionModal),
  { ssr: false }
)
const CategoryManagerModal = dynamic(
  () =>
    import("./category-manager-modal").then((mod) => mod.CategoryManagerModal),
  { ssr: false }
)
const LocalMigrationDialog = dynamic(
  () =>
    import("@/components/migration/local-migration-dialog").then(
      (mod) => mod.LocalMigrationDialog
    ),
  { ssr: false }
)

const EMPTY_CATEGORIES: DashboardCategoryOption[] = []

interface HabitListProps {
  initialItems: TodayItemDTO[]
  initialCategories?: DashboardCategoryOption[]
  dailyEnergy?: EnergyLevel | null
  dailyEnergyNote?: string | null
  dateStr?: string
  userEmail?: string | null
  streakBeforeToday?: number
  initialQuote?: QuoteItem
}

export function HabitList({
  initialItems,
  initialCategories = EMPTY_CATEGORIES,
  dailyEnergy,
  dailyEnergyNote,
  dateStr,
  userEmail,
  streakBeforeToday = 0,
  initialQuote,
}: HabitListProps) {
  const { dict, format, locale } = useI18n()
  const openQuickAdd = React.useContext(QuickAddContext)
  const secDict = dict.dashboard.sections
  const [energy, setEnergy] = React.useState(dailyEnergy)
  const [effectiveDate, setEffectiveDate] = React.useState(
    () => dateStr || getBrowserToday()
  )
  const {
    items: savedItems,
    setItems,
    pendingIds,
    mutateItem,
  } = useDashboardItems(initialItems, dateStr || getBrowserToday())
  const [currentStreakBeforeToday, setCurrentStreakBeforeToday] =
    React.useState(streakBeforeToday)
  const [showAllEnergy, setShowAllEnergy] = React.useState(false)
  const [recentlyCompletedTodoIds, setRecentlyCompletedTodoIds] =
    React.useState<Set<string>>(() => new Set())

  React.useEffect(() => {
    setCurrentStreakBeforeToday(streakBeforeToday)
  }, [streakBeforeToday])
  const items = React.useMemo(
    () =>
      savedItems.map((item) => recommendForEnergy(item, energy || "NORMAL")),
    [savedItems, energy]
  )
  const [categories, setCategories] =
    React.useState<DashboardCategoryOption[]>(initialCategories)
  const [selectedCategory, setSelectedCategory] = React.useState<string>("ALL")
  const [recordingItem, setRecordingItem] = React.useState<TodayItemDTO | null>(
    null
  )
  const [recordModalOpen, setRecordModalOpen] = React.useState(false)
  const [recordModalMounted, setRecordModalMounted] = React.useState(false)
  const [categoryModalOpen, setCategoryModalOpen] = React.useState(false)
  const [categoryModalMounted, setCategoryModalMounted] = React.useState(false)
  const [migrationModalMounted, setMigrationModalMounted] =
    React.useState(false)

  React.useEffect(() => {
    setRecordingItem((current) => {
      if (!current) return current
      return savedItems.find((item) => item.id === current.id) ?? current
    })
  }, [savedItems])

  const listContainerRef = React.useRef<HTMLDivElement>(null)
  const habitSectionRef = React.useRef<HTMLElement>(null)
  const recordTriggerRef = React.useRef<HTMLElement | null>(null)
  const categoryTriggerRef = React.useRef<HTMLButtonElement | null>(null)
  const refreshRequestRef = React.useRef<AbortController | null>(null)
  const refreshSequenceRef = React.useRef(0)
  const latestRefreshPromiseRef = React.useRef<Promise<boolean> | null>(null)
  const queuedRefreshRef = React.useRef<number | null>(null)

  const fetchCategories = React.useCallback(async () => {
    try {
      const res = await fetch("/api/categories")
      if (res.ok) {
        const data = await res.json()
        setCategories(data)
      }
    } catch (e) {
      console.error("Failed to fetch categories", e)
    }
  }, [])

  const refreshItems = React.useCallback((): Promise<boolean> => {
    const requestSequence = ++refreshSequenceRef.current
    refreshRequestRef.current?.abort()
    const controller = new AbortController()
    refreshRequestRef.current = controller

    const request = (async (): Promise<
      "succeeded" | "failed" | "superseded"
    > => {
      try {
        // Resolve today on the server so a tab left open across midnight cannot
        // keep writing to yesterday's date.
        const res = await fetchWithNetworkRetry(
          "/api/dashboard/today",
          {
            signal: controller.signal,
            cache: "no-store",
          },
          { timeoutMs: 5_000, retryCount: 0 }
        )
        if (
          requestSequence !== refreshSequenceRef.current ||
          controller.signal.aborted
        ) {
          return "superseded"
        }
        if (!res.ok) return "failed"
        const data = await res.json()
        if (requestSequence !== refreshSequenceRef.current) {
          return "superseded"
        }
        setItems(data.items || [], data.date)
        if (typeof data.date === "string" && data.date) {
          setEffectiveDate(data.date)
        }
        if (data.dailyEnergy !== undefined) {
          setEnergy(data.dailyEnergy)
        }
        if (typeof data.stats?.streakBeforeToday === "number") {
          setCurrentStreakBeforeToday(data.stats.streakBeforeToday)
        }
        return "succeeded"
      } catch (error) {
        if (
          (error instanceof DOMException && error.name === "AbortError") ||
          requestSequence !== refreshSequenceRef.current
        ) {
          return "superseded"
        }
        console.error("Failed to refresh items", error)
        return "failed"
      }
    })()

    let publicPromise: Promise<boolean>
    publicPromise = request.then((result) => {
      if (result === "succeeded") return true
      if (result === "failed") return false
      const latest = latestRefreshPromiseRef.current
      return latest && latest !== publicPromise ? latest : false
    })
    latestRefreshPromiseRef.current = publicPromise
    return publicPromise
  }, [setItems])

  const refreshAfterSave = React.useCallback(() => {
    if (queuedRefreshRef.current !== null) {
      window.clearTimeout(queuedRefreshRef.current)
    }
    queuedRefreshRef.current = window.setTimeout(() => {
      queuedRefreshRef.current = null
      void refreshItems()
    }, 275)
  }, [refreshItems])

  React.useEffect(() => {
    if (!dateStr) return
    setEffectiveDate(dateStr)
  }, [dateStr])

  React.useEffect(() => {
    const refreshVisibleDashboard = () => {
      if (document.visibilityState === "visible") void refreshItems()
    }
    const handleVisibilityChange = () => {
      refreshVisibleDashboard()
    }

    window.addEventListener("focus", refreshVisibleDashboard)
    document.addEventListener("visibilitychange", handleVisibilityChange)
    const interval = window.setInterval(refreshVisibleDashboard, 60_000)
    return () => {
      window.removeEventListener("focus", refreshVisibleDashboard)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.clearInterval(interval)
      refreshRequestRef.current?.abort()
      if (queuedRefreshRef.current !== null) {
        window.clearTimeout(queuedRefreshRef.current)
        queuedRefreshRef.current = null
      }
    }
  }, [refreshItems])

  const handleOpenRecord = React.useCallback(
    (targetItem: TodayItemDTO, preferredTrigger?: HTMLElement | null) => {
      dismissToast()
      const focused = preferredTrigger || document.activeElement
      recordTriggerRef.current =
        focused instanceof HTMLElement &&
        focused.isConnected &&
        focused.closest<HTMLElement>("[data-flip-id]")?.dataset.flipId ===
          targetItem.id
          ? focused
          : null
      setRecordModalMounted(true)
      setRecordingItem(targetItem)
      setRecordModalOpen(true)
    },
    []
  )

  const handleCategoryRefresh = React.useCallback(() => {
    void Promise.all([fetchCategories(), refreshItems()])
  }, [fetchCategories, refreshItems])

  React.useEffect(() => {
    setCategories(initialCategories)
  }, [initialCategories])

  React.useEffect(() => {
    setEnergy(dailyEnergy)
  }, [dailyEnergy])

  const isLowEnergyMode = energy === "LOW" || energy === "REST"
  const {
    hasHabits,
    activeHabits,
    pendingTodos,
    completedTodos,
    hiddenHabitsCount,
  } = React.useMemo(
    () =>
      partitionDashboardItems(
        items,
        selectedCategory,
        isLowEnergyMode,
        showAllEnergy,
        recentlyCompletedTodoIds
      ),
    [
      items,
      selectedCategory,
      isLowEnergyMode,
      showAllEnergy,
      recentlyCompletedTodoIds,
    ]
  )

  const stableMutateItem = React.useCallback<typeof mutateItem>(
    async (targetItem, optimistic, save) => {
      const isTodo = targetItem.type === "TODO"
      const wasCompleted = isTodo && isTodoCompleted(targetItem)
      const optimisticCompleted =
        isTodo &&
        (optimistic?.status === "COMPLETED" ||
          optimistic?.todayCheckIn?.status === "COMPLETED")

      if (isTodo) {
        setRecentlyCompletedTodoIds((current) => {
          const next = new Set(current)
          if (optimisticCompleted) {
            next.add(targetItem.id)
          } else if (optimistic?.status === "ACTIVE") {
            next.delete(targetItem.id)
          }
          return next
        })
      }

      try {
        await mutateItem(targetItem, optimistic, save)
      } catch (error) {
        if (isTodo) {
          setRecentlyCompletedTodoIds((current) => {
            const next = new Set(current)
            if (wasCompleted) {
              next.add(targetItem.id)
            } else {
              next.delete(targetItem.id)
            }
            return next
          })
        }
        throw error
      }
    },
    [mutateItem]
  )
  // A just-completed task remains in this section until the next page visit so
  // success does not move it away under the user's pointer. The count therefore
  // tracks the rows actually shown here.
  const openTodoCount = pendingTodos.length
  const visibleItemCount =
    activeHabits.length + pendingTodos.length + completedTodos.length
  const categoryHiddenCount =
    selectedCategory === "ALL"
      ? 0
      : items.filter(
          (item) =>
            (item.type === "TODO" || isHabitInTodayFocus(item)) &&
            (item.customCategory || item.layer) !== selectedCategory
        ).length
  const selectedCategoryLabel =
    selectedCategory === "ALL"
      ? ""
      : categoryLabel(
          categories.find((category) => category.name === selectedCategory) ?? {
            name: selectedCategory,
          },
          locale
        )
  const filterAnnouncement =
    selectedCategory === "ALL"
      ? format(dict.dashboard.actions.filterSummary, {
          visible: visibleItemCount,
          hidden: showAllEnergy ? 0 : hiddenHabitsCount,
        })
      : format(dict.dashboard.actions.filterSummaryCategory, {
          category: selectedCategoryLabel,
          visible: visibleItemCount,
          hidden: categoryHiddenCount + (showAllEnergy ? 0 : hiddenHabitsCount),
        })

  const nextUnrecorded = activeHabits.find(
    (item) => !isHabitRecordedForToday(item) && !pendingIds.has(item.id)
  )
  const jumpToNextRecord = () => {
    const row = Array.from(
      listContainerRef.current?.querySelectorAll<HTMLElement>(
        "[data-flip-id]"
      ) ?? []
    ).find((element) => element.dataset.flipId === nextUnrecorded?.id)
    const control = row?.querySelector<HTMLElement>("[data-row-action]")
    control?.focus({ preventScroll: true })
    row?.scrollIntoView({ block: "center" })
  }

  const getRecordReturnFocus = () => {
    const originalTrigger = recordTriggerRef.current
    if (originalTrigger?.isConnected && !originalTrigger.matches(":disabled")) {
      return originalTrigger
    }

    const rows =
      listContainerRef.current?.querySelectorAll<HTMLElement>("[data-flip-id]")
    const row =
      rows &&
      Array.from(rows).find(
        (element) => element.dataset.flipId === recordingItem?.id
      )
    return (
      row?.querySelector<HTMLElement>("[data-record-trigger]:not(:disabled)") ??
      row ??
      habitSectionRef.current
    )
  }

  const migration = useLocalMigration({
    userEmail,
    onSuccess: refreshItems,
  })

  React.useEffect(() => {
    if (migration.isModalOpen) {
      setMigrationModalMounted(true)
    }
  }, [migration.isModalOpen])

  return (
    <div className="space-y-5">
      {migration.isEligible && (
        <LocalMigrationBanner
          count={migration.pendingCount}
          email={userEmail || ""}
          onMergeNow={migration.openMigration}
          onRemindLater={migration.handleDismiss}
        />
      )}

      <div className="space-y-3">
        <TodayCompassCard
          embedded
          items={items}
          dailyEnergy={energy}
          dateStr={effectiveDate}
          onEnergyChange={setEnergy}
          onJumpToNextRecord={nextUnrecorded ? jumpToNextRecord : undefined}
          initialNote={dailyEnergyNote}
          streakBeforeToday={currentStreakBeforeToday}
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          onOpenCategories={(trigger) => {
            categoryTriggerRef.current = trigger
            setCategoryModalMounted(true)
            setCategoryModalOpen(true)
          }}
        />

        <LowEnergyBanner
          energy={energy}
          hiddenHabitsCount={hiddenHabitsCount}
          showAllEnergy={showAllEnergy}
          onToggleShowAll={() => setShowAllEnergy((value) => !value)}
        />

        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {filterAnnouncement}
        </p>

        <section
          ref={habitSectionRef}
          tabIndex={-1}
          aria-label={secDict.habitsTitle}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {activeHabits.length === 0 ? (
            <div className="rounded-2xl border border-dashed py-8 text-center text-xs text-muted-foreground">
              <p className="text-sm">
                {hasHabits ? secDict.noMatchingHabits : secDict.noHabits}
              </p>
              {hasHabits && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory("ALL")
                    setShowAllEnergy(true)
                  }}
                  className="mt-3 min-h-11 rounded-lg border px-4 py-2 text-sm font-medium"
                >
                  {dict.dashboard.actions.resetFilters}
                </button>
              )}
              {openQuickAdd ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={(event) => openQuickAdd(event.currentTarget)}
                  className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
                >
                  <Icons.add className="h-4 w-4" aria-hidden="true" />
                  {dict.dashboard.actions.newAction}
                </button>
              ) : (
                <Link
                  href="/items/new"
                  className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
                >
                  <Icons.add className="h-4 w-4" aria-hidden="true" />
                  {dict.dashboard.actions.newAction}
                </Link>
              )}
            </div>
          ) : (
            <>
              <h2 className="mb-2 text-ui-section font-semibold text-foreground">
                {secDict.habitsTitle}
              </h2>
              <div
                ref={listContainerRef}
                className="habit-row-list divide-y divide-border/70 rounded-xl border border-border/80 bg-card"
              >
                {activeHabits.map((item) => (
                  <HabitItem
                    key={item.id}
                    flipId={item.id}
                    item={item}
                    isLowEnergyMode={isLowEnergyMode}
                    onOpenRecord={handleOpenRecord}
                    onRefresh={refreshItems}
                    onSaveRefresh={refreshAfterSave}
                    onMutate={stableMutateItem}
                    getRemoveFocusFallback={() => habitSectionRef.current}
                    isPending={pendingIds.has(item.id)}
                    dateStr={effectiveDate}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {pendingTodos.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-ui-section font-semibold text-foreground">
              {secDict.todosTitle}
              <span className="ml-1.5 font-normal text-muted-foreground">
                ({openTodoCount})
              </span>
            </h2>
          </div>

          <div className="habit-row-list divide-y divide-border/70 rounded-xl border border-border/80 bg-card">
            {pendingTodos.map((item) => (
              <HabitItem
                key={item.id}
                item={item}
                isLowEnergyMode={isLowEnergyMode}
                onOpenRecord={handleOpenRecord}
                onRefresh={refreshItems}
                onMutate={stableMutateItem}
                getRemoveFocusFallback={() => habitSectionRef.current}
                isPending={pendingIds.has(item.id)}
                dateStr={effectiveDate}
              />
            ))}
          </div>
        </section>
      )}

      <CompletedTodosSection
        completedTodos={completedTodos}
        isLowEnergyMode={isLowEnergyMode}
        onOpenRecord={handleOpenRecord}
        onRefresh={refreshItems}
        onMutate={stableMutateItem}
        getRemoveFocusFallback={() => habitSectionRef.current}
        pendingIds={pendingIds}
        dateStr={effectiveDate}
      />

      <DailyFuel initialQuote={initialQuote} />

      {recordModalMounted && (
        <RecordActionModal
          item={recordingItem}
          open={recordModalOpen}
          onOpenChange={setRecordModalOpen}
          getReturnFocus={getRecordReturnFocus}
          onSuccess={refreshItems}
          onSaveRefresh={refreshAfterSave}
          saveNewAmountsInBackground
          onMutate={mutateItem}
          dateStr={effectiveDate}
        />
      )}

      {categoryModalMounted && (
        <CategoryManagerModal
          open={categoryModalOpen}
          onOpenChange={setCategoryModalOpen}
          getReturnFocus={() =>
            categoryTriggerRef.current ?? habitSectionRef.current
          }
          categories={categories}
          onRefresh={handleCategoryRefresh}
        />
      )}

      {(migrationModalMounted || migration.isModalOpen) && (
        <LocalMigrationDialog
          open={migration.isModalOpen}
          onOpenChange={migration.setIsModalOpen}
          email={userEmail || ""}
          isAnalyzing={migration.isAnalyzing}
          isMerging={migration.isMerging}
          step={migration.step}
          migrationPlan={migration.migrationPlan}
          mergeStats={migration.mergeStats}
          onUpdateItemAction={migration.handleUpdateItemAction}
          onBatchResolve={migration.handleBatchResolution}
          onExecuteMerge={migration.handleExecuteMerge}
          onDismiss={migration.handleDismiss}
          onCleanLocalData={migration.handleCleanLocalData}
          onKeepLocalBackup={migration.handleKeepLocalBackup}
        />
      )}
    </div>
  )
}
