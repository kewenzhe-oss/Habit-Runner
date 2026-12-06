"use client"

import * as React from "react"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { deriveHabitCheckIn } from "@/lib/domain/checkin"
import {
  checkInPatch,
  clearCheckInPatch,
  type MutateDashboardItem,
} from "@/lib/domain/dashboard"
import { formatDateInTimeZone } from "@/lib/domain/date"
import { formatLocalizedUnit, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

interface RecordActionModalProps {
  item: TodayItemDTO | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
  onMutate?: MutateDashboardItem
  dateStr?: string
}

export type HabitUnitType = "TIME" | "COUNT" | "BINARY"

interface UnitConfig {
  unitType: HabitUnitType
  targetAmount: number
  unitLabel: string
}

function parseItemUnitConfig(item: TodayItemDTO | null): UnitConfig {
  if (!item) {
    return { unitType: "TIME", targetAmount: 20, unitLabel: "分钟" }
  }

  if (item.unitType) {
    const fallbackLabel =
      item.unitType === "TIME"
        ? "分钟"
        : item.unitType === "COUNT"
          ? "个"
          : "次"
    return {
      unitType: item.unitType as HabitUnitType,
      targetAmount: item.targetAmount || (item.unitType === "BINARY" ? 1 : 20),
      unitLabel: item.unitLabel || fallbackLabel,
    }
  }

  const normalPreset = item.actionPresets.find((p) => p.energyLevel === "NORMAL")
  if (normalPreset?.description) {
    try {
      const parsed = JSON.parse(normalPreset.description)
      if (parsed.unitType) {
        return {
          unitType: parsed.unitType as HabitUnitType,
          targetAmount: parsed.targetAmount || 20,
          unitLabel:
            parsed.unitLabel || (parsed.unitType === "TIME" ? "分钟" : "个"),
        }
      }
    } catch {
      // ignore invalid JSON metadata
    }
  }

  const text = normalPreset?.actionText || item.title || ""
  if (
    text.includes("分钟") ||
    text.includes("小时") ||
    text.includes("min")
  ) {
    const match = text.match(/(\d+)\s*(分钟|小时|min)/)
    return {
      unitType: "TIME",
      targetAmount: match ? parseInt(match[1], 10) : 20,
      unitLabel: "分钟",
    }
  }
  if (
    text.includes("个") ||
    text.includes("组") ||
    text.includes("页") ||
    text.includes("次")
  ) {
    const match = text.match(/(\d+)\s*(个|组|页|次)/)
    return {
      unitType: "COUNT",
      targetAmount: match ? parseInt(match[1], 10) : 10,
      unitLabel: match ? match[2] : "个",
    }
  }

  return { unitType: "BINARY", targetAmount: 1, unitLabel: "次" }
}

function computeActionEnergy(
  unitType: HabitUnitType,
  binaryDone: boolean,
  actualAmount: number,
  targetAmount: number
): { computedEnergy: EnergyLevel; completionRatio: number } {
  if (unitType === "BINARY") {
    return {
      computedEnergy: binaryDone ? "NORMAL" : "REST",
      completionRatio: binaryDone ? 100 : 0,
    }
  }

  const target = targetAmount > 0 ? targetAmount : 1
  const completionRatio = Math.round(((actualAmount || 0) / target) * 100)

  if (actualAmount <= 0) {
    return { computedEnergy: "REST", completionRatio }
  }
  if (completionRatio >= 120) {
    return { computedEnergy: "HIGH", completionRatio }
  }
  if (completionRatio >= 80) {
    return { computedEnergy: "NORMAL", completionRatio }
  }
  return { computedEnergy: "LOW", completionRatio }
}

function buildShortcutAmounts(targetAmount: number): number[] {
  return Array.from(
    new Set([
      Math.max(1, Math.round(targetAmount * 0.5)),
      targetAmount,
      Math.max(targetAmount + 1, Math.round(targetAmount * 1.2)),
    ])
  )
}

function NumericalAmountPanel({
  unitConfig,
  actualAmount,
  amountInput,
  onAmountInputChange,
  onActualAmountChange,
  computedEnergy,
  completionRatio,
  isRestMode,
}: {
  unitConfig: UnitConfig
  actualAmount: number
  amountInput: string
  onAmountInputChange: (raw: string) => void
  onActualAmountChange: (amount: number) => void
  computedEnergy: EnergyLevel
  completionRatio: number
  isRestMode: boolean
}) {
  const { dict, locale } = useI18n()
  const shortcutAmounts = React.useMemo(
    () => buildShortcutAmounts(unitConfig.targetAmount),
    [unitConfig.targetAmount]
  )
  const energyKey = computedEnergy.toLowerCase() as
    | "high"
    | "normal"
    | "low"
    | "rest"

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Label htmlFor="actual-input" className="text-sm font-medium">
          {dict.action.modal.actualAmountLabel}
        </Label>
        <span className="text-sm text-muted-foreground">
          {dict.action.modal.targetBaselinePrefix}
          {unitConfig.targetAmount}{" "}
          {formatLocalizedUnit(
            unitConfig.targetAmount,
            unitConfig.unitLabel,
            locale
          )}
        </span>
      </div>
      <div className="relative">
        <Input
          id="actual-input"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          value={amountInput}
          onChange={(event) => {
            const raw = event.target.value
            onAmountInputChange(raw)
            if (raw.trim() === "") return
            const parsed = Number(raw)
            if (Number.isFinite(parsed) && parsed >= 0) {
              onActualAmountChange(parsed)
            }
          }}
          className="h-16 appearance-none rounded-xl pr-16 text-3xl font-semibold tabular-nums focus-visible:ring-1 sm:text-3xl [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
          {formatLocalizedUnit(actualAmount, unitConfig.unitLabel, locale)}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {shortcutAmounts.map((amount) => (
          <button
            key={amount}
            type="button"
            aria-pressed={actualAmount === amount && amountInput.trim() !== ""}
            onClick={() => {
              onActualAmountChange(amount)
              onAmountInputChange(String(amount))
            }}
            className={cn(
              "min-h-11 rounded-xl border px-2 py-2 text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              actualAmount === amount && amountInput.trim() !== ""
                ? "border-foreground bg-foreground font-medium text-background"
                : "border-input text-muted-foreground hover:bg-muted"
            )}
          >
            {amount} {formatLocalizedUnit(amount, unitConfig.unitLabel, locale)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-pressed={isRestMode}
          onClick={() => {
            const next = isRestMode ? unitConfig.targetAmount : 0
            onActualAmountChange(next)
            onAmountInputChange(String(next))
          }}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isRestMode
              ? "bg-muted font-medium text-foreground"
              : "text-muted-foreground hover:bg-muted"
          )}
        >
          <Icons.rest aria-hidden="true" className="h-4 w-4" />
          {dict.action.modal.restToggle}
          {isRestMode && <Icons.check aria-hidden="true" className="h-4 w-4" />}
        </button>
        {!isRestMode && (
          <span className="text-xs tabular-nums text-muted-foreground">
            {dict.common.energy[energyKey]} · {completionRatio}%
          </span>
        )}
      </div>
    </div>
  )
}

function BinaryStatusPanel({
  binaryDone,
  onBinaryDoneChange,
}: {
  binaryDone: boolean
  onBinaryDoneChange: (done: boolean) => void
}) {
  const { dict } = useI18n()

  return (
    <div
      className="grid grid-cols-2 gap-2"
      role="group"
      aria-label={dict.action.modal.binary.stateLabel}
    >
      {[true, false].map((done) => (
        <button
          key={String(done)}
          type="button"
          aria-pressed={binaryDone === done}
          onClick={() => onBinaryDoneChange(done)}
          className={cn(
            "flex min-h-14 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            binaryDone === done
              ? "border-foreground bg-foreground text-background"
              : "border-input text-muted-foreground hover:bg-muted"
          )}
        >
          {done ? (
            <Icons.check aria-hidden="true" className="h-5 w-5" />
          ) : (
            <Icons.rest aria-hidden="true" className="h-5 w-5" />
          )}
          {done
            ? dict.action.modal.binary.doneTitle
            : dict.action.modal.binary.restTitle}
        </button>
      ))}
    </div>
  )
}

function RecordActionExtras({
  extrasOpen,
  onExtrasOpenChange,
  isRestMode,
  restReason,
  onRestReasonChange,
  notes,
  onNotesChange,
  nextIntent,
  onNextIntentChange,
}: {
  extrasOpen: boolean
  onExtrasOpenChange: (open: boolean) => void
  isRestMode: boolean
  restReason: string
  onRestReasonChange: (reason: string) => void
  notes: string
  onNotesChange: (notes: string) => void
  nextIntent: string
  onNextIntentChange: (intent: string) => void
}) {
  const { dict } = useI18n()
  const presets = [
    dict.action.modal.restReason.presets.sickness,
    dict.action.modal.restReason.presets.timeConflict,
    dict.action.modal.restReason.presets.lowMood,
    dict.action.modal.restReason.presets.unexpectedEvent,
    dict.action.modal.restReason.presets.intentionalEmpty,
  ]

  return (
    <details
      open={extrasOpen}
      onToggle={(event) => onExtrasOpenChange(event.currentTarget.open)}
      className="group border-t"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {notes || nextIntent || restReason
          ? dict.action.modal.extrasFilled
          : dict.action.modal.extras}
        <Icons.down
          aria-hidden="true"
          className="h-4 w-4 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-4 pb-2 pt-2">
        {isRestMode && (
          <div className="space-y-2">
            <Label className="text-sm">
              {dict.action.modal.restReason.label}
            </Label>
            <div className="flex flex-wrap gap-2">
              {presets.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  aria-pressed={restReason === reason}
                  onClick={() =>
                    onRestReasonChange(restReason === reason ? "" : reason)
                  }
                  className={cn(
                    "min-h-11 rounded-lg border px-3 text-sm",
                    restReason === reason
                      ? "bg-muted font-medium"
                      : "text-muted-foreground"
                  )}
                >
                  {reason}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="action-notes" className="text-sm">
            {dict.action.modal.reflection.label}
          </Label>
          <Textarea
            id="action-notes"
            value={notes}
            onChange={(event) => onNotesChange(event.target.value)}
            placeholder={dict.action.modal.reflection.placeholder}
            rows={2}
            className="rounded-xl text-base sm:text-sm"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="next-intent" className="text-sm">
            {dict.action.modal.nextIntentLabel}
          </Label>
          <Input
            id="next-intent"
            value={nextIntent}
            onChange={(event) => onNextIntentChange(event.target.value)}
            placeholder={dict.action.modal.nextIntentPlaceholder}
            maxLength={200}
            className="rounded-xl text-base sm:text-sm"
          />
        </div>
      </div>
    </details>
  )
}

export function RecordActionModal({
  item,
  open,
  onOpenChange,
  onSuccess,
  onMutate,
  dateStr,
}: RecordActionModalProps) {
  const { dict, locale } = useI18n()
  const unitConfig = React.useMemo(() => parseItemUnitConfig(item), [item])

  const [actualAmount, setActualAmount] = React.useState<number>(
    unitConfig.targetAmount || 20
  )
  const [amountInput, setAmountInput] = React.useState<string>(
    String(unitConfig.targetAmount || 20)
  )
  const [binaryDone, setBinaryDone] = React.useState<boolean>(true)
  const [restReason, setRestReason] = React.useState<string>("")
  const [notes, setNotes] = React.useState<string>("")
  const [nextIntent, setNextIntent] = React.useState<string>("")
  const [isLoading, setIsLoading] = React.useState(false)
  const [extrasOpen, setExtrasOpen] = React.useState(false)
  const titleRef = React.useRef<HTMLHeadingElement>(null)

  React.useEffect(() => {
    if (!item) return
    const defaultAmount = unitConfig.targetAmount || 20
    setActualAmount(defaultAmount)
    setAmountInput(String(defaultAmount))
    setBinaryDone(true)
    setRestReason("")
    setExtrasOpen(
      Boolean(
        item.todayCheckIn?.notes ||
          item.todayCheckIn?.nextIntent ||
          item.todayCheckIn?.restReasonTag
      )
    )
    setNotes(item.todayCheckIn?.notes || "")
    setNextIntent(item.todayCheckIn?.nextIntent || "")

    if (item.todayCheckIn?.status === "REST") {
      setActualAmount(0)
      setAmountInput("0")
      setBinaryDone(false)
      if (item.todayCheckIn.restReasonTag) {
        setRestReason(item.todayCheckIn.restReasonTag)
      }
    } else if (
      item.todayCheckIn?.actualAmount !== null &&
      item.todayCheckIn?.actualAmount !== undefined
    ) {
      setActualAmount(item.todayCheckIn.actualAmount)
      setAmountInput(String(item.todayCheckIn.actualAmount))
    }
  }, [item, unitConfig, open])

  if (!item) return null

  const { computedEnergy, completionRatio } = computeActionEnergy(
    unitConfig.unitType,
    binaryDone,
    actualAmount,
    unitConfig.targetAmount
  )
  const isRestMode = computedEnergy === "REST"

  const handleSave = async () => {
    setIsLoading(true)
    try {
      const input = {
        actualAmount:
          unitConfig.unitType === "BINARY"
            ? isRestMode
              ? 0
              : 1
            : actualAmount,
        restReasonTag: isRestMode
          ? restReason || dict.action.modal.mapping.restTitle
          : null,
        notes: notes.trim() || undefined,
        nextIntent: nextIntent.trim() || undefined,
      }
      const optimistic = deriveHabitCheckIn({ ...item, ...unitConfig }, input)
      const save = async () => {
        const res = await fetch(`/api/items/${item.id}/checkin`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...input, date: dateStr }),
        })
        if (!res.ok) throw new Error(dict.common.notifications.saveFailed)
        const { streaks, ...checkIn } = await res.json()
        return checkInPatch(item, dateStr, checkIn, streaks)
      }

      if (onMutate) {
        await onMutate(
          item,
          checkInPatch(item, dateStr, {
            id: `pending-${item.id}`,
            ...optimistic,
          }),
          save
        )
      } else {
        await save()
        onSuccess()
      }

      toast({ title: dict.action.modal.saved })
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: dict.common.notifications.saveFailed,
        description: err.message,
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleRemoveTodayCheckIn = async () => {
    setIsLoading(true)
    const targetDate = dateStr || formatDateInTimeZone()
    try {
      const remove = async () => {
        const res = await fetch(
          `/api/items/${item.id}/checkin?date=${encodeURIComponent(targetDate)}`,
          { method: "DELETE" }
        )
        if (!res.ok) throw new Error(dict.common.notifications.updateFailed)
        const { streaks } = await res.json()
        return clearCheckInPatch(item, targetDate, streaks)
      }

      if (onMutate) {
        await onMutate(
          item,
          clearCheckInPatch(item, targetDate, {
            actionStreak: Math.max(0, (item.actionStreak ?? 1) - 1),
            rhythmStreak: Math.max(0, (item.rhythmStreak ?? 1) - 1),
          }),
          remove
        )
      } else {
        await remove()
        onSuccess()
      }

      toast({
        title: locale === "zh" ? "已撤销今日记录" : "Today's check-in removed",
      })
      onOpenChange(false)
    } catch (err: any) {
      toast({
        title: dict.common.notifications.updateFailed,
        description: err.message,
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          titleRef.current?.focus()
        }}
        className="bottom-0 top-auto flex max-h-[calc(100dvh-0.5rem)] w-full translate-y-0 flex-col overflow-hidden rounded-b-none rounded-t-2xl sm:bottom-auto sm:top-1/2 sm:w-[calc(100%-1rem)] sm:max-w-[420px] sm:-translate-y-1/2 sm:rounded-2xl"
      >
        <DialogHeader className="shrink-0 pr-10 text-left">
          <DialogTitle
            ref={titleRef}
            tabIndex={-1}
            className="text-xl font-semibold leading-snug outline-none"
          >
            {item.title}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {dict.action.modal.description}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain py-1">
          {unitConfig.unitType !== "BINARY" ? (
            <NumericalAmountPanel
              unitConfig={unitConfig}
              actualAmount={actualAmount}
              amountInput={amountInput}
              onAmountInputChange={setAmountInput}
              onActualAmountChange={setActualAmount}
              computedEnergy={computedEnergy}
              completionRatio={completionRatio}
              isRestMode={isRestMode}
            />
          ) : (
            <BinaryStatusPanel
              binaryDone={binaryDone}
              onBinaryDoneChange={setBinaryDone}
            />
          )}

          <RecordActionExtras
            extrasOpen={extrasOpen}
            onExtrasOpenChange={setExtrasOpen}
            isRestMode={isRestMode}
            restReason={restReason}
            onRestReasonChange={setRestReason}
            notes={notes}
            onNotesChange={setNotes}
            nextIntent={nextIntent}
            onNextIntentChange={setNextIntent}
          />

          {item.toolLinks.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {item.toolLinks.map((tool) => (
                <a
                  key={tool.id}
                  href={tool.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted"
                >
                  <Icons.externalLink aria-hidden="true" className="h-4 w-4" />
                  {tool.title}
                </a>
              ))}
            </div>
          )}
        </div>
        <DialogFooter className="shrink-0 flex-col gap-2 border-t pb-[env(safe-area-inset-bottom)] pt-3 sm:flex-col sm:space-x-0 sm:pb-0">
          <Button
            type="button"
            onClick={handleSave}
            disabled={isLoading}
            className="h-12 w-full rounded-xl"
          >
            {isLoading && (
              <Icons.spinner
                aria-hidden="true"
                className="mr-2 h-4 w-4 animate-spin"
              />
            )}
            {isLoading
              ? dict.common.status.saving
              : isRestMode
                ? dict.action.modal.saveRest
                : dict.action.modal.confirmButton}
          </Button>
          {item.todayCheckIn && (
            <Button
              type="button"
              variant="ghost"
              onClick={handleRemoveTodayCheckIn}
              disabled={isLoading}
              className="min-h-11 w-full rounded-xl text-sm text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
            >
              {locale === "zh" ? "撤销今日记录" : "Remove today's log"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
