"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { recommendForEnergy } from "@/lib/domain/dashboard"
import { useI18n } from "@/lib/i18n"
import { useDashboardItems } from "@/hooks/use-dashboard-items"
import { useLocalMigration } from "@/hooks/use-local-migration"
import { Icons } from "@/components/icons"
import { LocalMigrationBanner } from "@/components/migration/local-migration-banner"

import { HabitItem } from "./habit-item"
import {
  CategoryFilterToolbar,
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
}

export function HabitList({
  initialItems,
  initialCategories = EMPTY_CATEGORIES,
  dailyEnergy,
  dailyEnergyNote,
  dateStr,
  userEmail,
}: HabitListProps) {
  const { dict, format } = useI18n()
  const secDict = dict.dashboard.sections
  const {
    items: savedItems,
    setItems,
    pendingIds,
    mutateItem,
  } = useDashboardItems(initialItems)
  const [energy, setEnergy] = React.useState(dailyEnergy)
  const [showAllEnergy, setShowAllEnergy] = React.useState(false)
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
      }
    } catch (e) {
      console.error("Failed to refresh items", e)
    }
  }, [dateStr, setItems])

  const handleOpenRecord = React.useCallback((targetItem: TodayItemDTO) => {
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

      <TodayCompassCard
        items={items}
        dailyEnergy={energy}
        dateStr={dateStr}
        initialEnergy={energy}
        onEnergyChange={setEnergy}
        initialNote={dailyEnergyNote}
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
        onOpenManager={() => {
          setCategoryModalMounted(true)
          setCategoryModalOpen(true)
        }}
      />

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {secDict.habitsTitle}
            {activeHabits.length > 0 && (
              <span className="ml-1.5 font-normal text-muted-foreground">
                ({activeHabits.length})
              </span>
            )}
          </h2>
        </div>

        {activeHabits.length === 0 ? (
          <div className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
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
              className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              <Icons.add className="h-4 w-4" />
              {dict.dashboard.actions.newAction}
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border border-border/50 bg-card px-4">
            {pendingHabits.map((item) => (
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

            {pendingHabits.length > 0 && checkedHabits.length > 0 && (
              <div className="flex items-center gap-2 py-1">
                <div className="h-px flex-1 bg-border/40" />
                <span className="text-xs text-muted-foreground">
                  {format(secDict.completedCount, {
                    count: checkedHabits.length,
                  })}
                </span>
                <div className="h-px flex-1 bg-border/40" />
              </div>
            )}

            {checkedHabits.map((item) => (
              <HabitItem
                key={item.id}
                item={item}
                isLowEnergyMode={isLowEnergyMode}
                isDimmed
                onOpenRecord={handleOpenRecord}
                onRefresh={refreshItems}
                onMutate={mutateItem}
                isPending={pendingIds.has(item.id)}
                dateStr={dateStr}
              />
            ))}
          </div>
        )}
      </section>

      {pendingTodos.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">
              {secDict.todosTitle}
              <span className="ml-1.5 font-normal text-muted-foreground">
                ({pendingTodos.length})
              </span>
            </h2>
          </div>

          <div className="rounded-xl border border-border/50 bg-card px-4">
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

      {recordModalMounted && (
        <RecordActionModal
          item={recordingItem}
          open={recordModalOpen}
          onOpenChange={setRecordModalOpen}
          onSuccess={refreshItems}
          onMutate={mutateItem}
          dateStr={dateStr}
        />
      )}

      {categoryModalMounted && (
        <CategoryManagerModal
          open={categoryModalOpen}
          onOpenChange={setCategoryModalOpen}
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
