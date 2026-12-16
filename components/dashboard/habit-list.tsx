"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { isRhythmCheckInStatus } from "@/lib/domain/checkin"
import { recommendForEnergy } from "@/lib/domain/dashboard"
import { useI18n } from "@/lib/i18n"
import type { QuoteItem } from "@/lib/quotes"
import { useDashboardItems } from "@/hooks/use-dashboard-items"
import { useFlipList } from "@/hooks/use-flip-list"
import { useLocalMigration } from "@/hooks/use-local-migration"
import { IconKeys, Icons } from "@/components/icons"
import { LocalMigrationBanner } from "@/components/migration/local-migration-banner"

import { DailyFuel } from "./daily-fuel"
import { HabitItem } from "./habit-item"
import {
  CategoryFilterToolbar,
  CompletedTodosSection,
  DashboardCategoryOption,
  LowEnergyBanner,
  partitionDashboardItems,
} from "./habit-list-sections"
import { useOrbFlight } from "./orb-flight-layer"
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
  const { dict, format } = useI18n()
  const secDict = dict.dashboard.sections
  const compassDict = dict.dashboard.compass
  const {
    items: savedItems,
    setItems,
    pendingIds,
    mutateItem,
  } = useDashboardItems(initialItems)
  const [energy, setEnergy] = React.useState(dailyEnergy)
  const [currentStreakBeforeToday, setCurrentStreakBeforeToday] =
    React.useState(streakBeforeToday)
  const [showAllEnergy, setShowAllEnergy] = React.useState(false)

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

  const todayCircleRef = React.useRef<HTMLDivElement>(null)
  const habitSectionRef = React.useRef<HTMLElement>(null)
  const recordTriggerRef = React.useRef<HTMLElement | null>(null)
  const categoryTriggerRef = React.useRef<HTMLButtonElement | null>(null)
  const { launchOrb, OrbLayer } = useOrbFlight(todayCircleRef)
  const [pendingLandIds, setPendingLandIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const hasInteractedRef = React.useRef(false)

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

  const refreshItems = React.useCallback(async () => {
    try {
      const query = dateStr ? `?date=${encodeURIComponent(dateStr)}` : ""
      const res = await fetch(`/api/dashboard/today${query}`)
      if (res.ok) {
        const data = await res.json()
        setItems(data.items || [])
        if (data.dailyEnergy !== undefined) {
          setEnergy(data.dailyEnergy)
        }
        if (typeof data.stats?.streakBeforeToday === "number") {
          setCurrentStreakBeforeToday(data.stats.streakBeforeToday)
        }
      }
    } catch (e) {
      console.error("Failed to refresh items", e)
    }
  }, [dateStr, setItems])

  const handleOpenRecord = React.useCallback((targetItem: TodayItemDTO) => {
    const focused = document.activeElement
    recordTriggerRef.current =
      focused instanceof HTMLElement &&
      focused.closest<HTMLElement>("[data-flip-id]")?.dataset.flipId ===
        targetItem.id
        ? focused
        : null
    setRecordModalMounted(true)
    setRecordingItem(targetItem)
    setRecordModalOpen(true)
  }, [])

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
    pendingHabits,
    checkedHabits,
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
        showAllEnergy
      ),
    [items, selectedCategory, isLowEnergyMode, showAllEnergy]
  )

  const routines = React.useMemo(
    () =>
      items.filter(
        (item) => item.type === "HABIT" || item.type === "QUIT_HABIT"
      ),
    [items]
  )

  const flipOrderKey = React.useMemo(
    () =>
      `${pendingHabits.map((i) => i.id).join(",")}|${checkedHabits
        .map((i) => i.id)
        .join(",")}`,
    [pendingHabits, checkedHabits]
  )
  const { containerRef: listContainerRef, capturePositions } =
    useFlipList(flipOrderKey)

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
      row?.querySelector("a") ??
      habitSectionRef.current
    )
  }

  const shouldCelebrate =
    routines.length > 0 &&
    routines.every((item) =>
      isRhythmCheckInStatus(item.todayCheckIn?.status)
    ) &&
    pendingLandIds.size === 0

  const [isCelebrationFused, setIsCelebrationFused] = React.useState<boolean>(
    () => shouldCelebrate
  )

  React.useEffect(() => {
    if (!shouldCelebrate) {
      setIsCelebrationFused(false)
      return
    }
    const reduced =
      typeof window === "undefined" ||
      !window.matchMedia ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!hasInteractedRef.current || reduced) {
      setIsCelebrationFused(true)
      return
    }
    const timer = window.setTimeout(() => {
      setIsCelebrationFused(true)
    }, 240)
    return () => window.clearTimeout(timer)
  }, [shouldCelebrate])

  const handleCheckInLaunch = React.useCallback(
    (itemId: string, sourceEl: HTMLElement | null, iconKey: IconKeys) => {
      hasInteractedRef.current = true
      capturePositions()

      let willFly = false
      setPendingLandIds((prev) => {
        const next = new Set(prev)
        next.add(itemId)
        return next
      })

      willFly = launchOrb({
        sourceEl,
        iconKey,
        onLand: () => {
          setPendingLandIds((prev) => {
            if (!prev.has(itemId)) return prev
            const next = new Set(prev)
            next.delete(itemId)
            return next
          })
        },
      })

      if (!willFly) {
        setPendingLandIds((prev) => {
          if (!prev.has(itemId)) return prev
          const next = new Set(prev)
          next.delete(itemId)
          return next
        })
      }
    },
    [capturePositions, launchOrb]
  )

  const handleCheckInUndo = React.useCallback(
    (itemId: string) => {
      hasInteractedRef.current = true
      capturePositions()
      setPendingLandIds((prev) => {
        if (!prev.has(itemId)) return prev
        const next = new Set(prev)
        next.delete(itemId)
        return next
      })
    },
    [capturePositions]
  )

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
      {OrbLayer}

      {migration.isEligible && (
        <LocalMigrationBanner
          count={migration.pendingCount}
          email={userEmail || ""}
          onMergeNow={migration.openMigration}
          onRemindLater={migration.handleDismiss}
        />
      )}

      {/* Unified Today Focus Card */}
      <div className="space-y-3 rounded-2xl border border-border/50 bg-card p-4 shadow-[0_2px_20px_-4px_rgba(15,23,42,0.07),0_1px_3px_rgba(15,23,42,0.04)] dark:border-border/80 dark:shadow-none sm:space-y-4 sm:rounded-3xl sm:p-6">
        <TodayCompassCard
          embedded
          items={items}
          dailyEnergy={energy}
          dateStr={dateStr}
          onEnergyChange={(next) => {
            hasInteractedRef.current = true
            setEnergy(next)
          }}
          initialNote={dailyEnergyNote}
          streakBeforeToday={currentStreakBeforeToday}
          pendingLandIds={pendingLandIds}
          isCelebrationFused={isCelebrationFused}
          todayCircleRef={todayCircleRef}
        />

        <LowEnergyBanner
          energy={energy}
          hiddenHabitsCount={hiddenHabitsCount}
          showAllEnergy={showAllEnergy}
          onToggleShowAll={() => setShowAllEnergy((value) => !value)}
        />

        <CategoryFilterToolbar
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          onOpenManager={(trigger) => {
            categoryTriggerRef.current = trigger
            setCategoryModalMounted(true)
            setCategoryModalOpen(true)
          }}
        />

        <section
          ref={habitSectionRef}
          tabIndex={-1}
          aria-label={secDict.habitsTitle}
          className="border-t border-border/50 pt-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              <Link
                href="/items/new"
                className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                <Icons.add className="h-4 w-4" />
                {dict.dashboard.actions.newAction}
              </Link>
            </div>
          ) : (
            <div ref={listContainerRef} className="space-y-1">
              {pendingHabits.map((item) => (
                <HabitItem
                  key={item.id}
                  flipId={item.id}
                  item={item}
                  isLowEnergyMode={isLowEnergyMode}
                  onOpenRecord={handleOpenRecord}
                  onRefresh={refreshItems}
                  onMutate={mutateItem}
                  onCheckInLaunch={handleCheckInLaunch}
                  onCheckInUndo={handleCheckInUndo}
                  isPending={pendingIds.has(item.id)}
                  dateStr={dateStr}
                />
              ))}

              {checkedHabits.length > 0 && (
                <div className="pt-2">
                  <div className="mb-1 flex items-center gap-2 border-t border-border/40 px-2 pt-3">
                    <span className="text-xs font-medium text-muted-foreground">
                      {format(
                        compassDict.doneSectionTitle || secDict.completedCount,
                        { count: checkedHabits.length }
                      )}
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {checkedHabits.map((item) => (
                      <HabitItem
                        key={item.id}
                        flipId={item.id}
                        item={item}
                        isLowEnergyMode={isLowEnergyMode}
                        onOpenRecord={handleOpenRecord}
                        onRefresh={refreshItems}
                        onMutate={mutateItem}
                        onCheckInLaunch={handleCheckInLaunch}
                        onCheckInUndo={handleCheckInUndo}
                        isPending={pendingIds.has(item.id)}
                        dateStr={dateStr}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {pendingTodos.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-foreground">
              {secDict.todosTitle}
              <span className="ml-1.5 font-normal text-muted-foreground">
                ({pendingTodos.length})
              </span>
            </h2>
          </div>

          <div className="rounded-2xl border border-border/50 bg-card px-2.5 py-1.5 shadow-[0_1px_12px_-4px_rgba(15,23,42,0.05)] dark:border-border/80 dark:shadow-none sm:rounded-3xl sm:px-3 sm:py-2">
            {pendingTodos.map((item) => (
              <HabitItem
                key={item.id}
                item={item}
                isLowEnergyMode={isLowEnergyMode}
                onOpenRecord={handleOpenRecord}
                onRefresh={refreshItems}
                onMutate={mutateItem}
                isPending={pendingIds.has(item.id)}
                dateStr={dateStr}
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
        onMutate={mutateItem}
        pendingIds={pendingIds}
        dateStr={dateStr}
      />

      <DailyFuel initialQuote={initialQuote} />

      {recordModalMounted && (
        <RecordActionModal
          item={recordingItem}
          open={recordModalOpen}
          onOpenChange={setRecordModalOpen}
          getReturnFocus={getRecordReturnFocus}
          onSuccess={refreshItems}
          onMutate={mutateItem}
          dateStr={dateStr}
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
