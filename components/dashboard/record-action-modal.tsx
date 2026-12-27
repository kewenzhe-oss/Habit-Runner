"use client"

import * as React from "react"
import { EnergyLevel, TodayItemDTO } from "@/types"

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
import { MAX_HABIT_ACTUAL_AMOUNT } from "@/lib/config/habit"
import {
  deriveHabitCheckIn,
  getHabitRecordingUnit,
  resolveActualEnergy,
  type HabitUnitType,
} from "@/lib/domain/checkin"
import {
  checkInPatch,
  clearCheckInPatch,
  type MutateDashboardItem,
} from "@/lib/domain/dashboard"
import { getBrowserToday } from "@/lib/domain/date"
import { triggerHaptic } from "@/lib/haptics"
import {
  formatLocalizedRestReason,
  formatLocalizedUnit,
  useI18n,
} from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { getSafeExternalUrl } from "@/lib/validations/common"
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
import { ToastAction } from "@/components/ui/toast"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

const MAX_NOTES_LENGTH = 500

function waitForDomCommit() {
  return new Promise<void>((resolve) => {
    window.setTimeout(() => window.setTimeout(resolve, 0), 0)
  })
}

interface RecordActionModalProps {
  item: TodayItemDTO | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void | Promise<boolean | void>
  onSaveRefresh?: () => void | Promise<boolean | void>
  saveNewAmountsInBackground?: boolean
  onMutate?: MutateDashboardItem
  dateStr?: string
  getReturnFocus?: () => HTMLElement | null | undefined
}

interface UnitConfig {
  unitType: HabitUnitType
  targetAmount: number
  unitLabel: string
}

type RecordRevision = {
  itemId: string
  date: string
  itemTitle: string
  unitType: HabitUnitType
  targetAmount: number
  unitLabel: string
  checkInId: string | null
  version: number | null
  updatedAt: string | null
}

type SubmittedDraft = {
  revision: RecordRevision
  amount: string
  restReason: string
  notes: string
  nextIntent: string
  extrasOpen: boolean
  error?: string
}

function getRecordRevision(
  item: TodayItemDTO,
  date: string,
  unitConfig: UnitConfig
): RecordRevision {
  const checkIn = item.todayCheckIn
  return {
    itemId: item.id,
    date,
    itemTitle: item.title,
    unitType: unitConfig.unitType,
    targetAmount: unitConfig.targetAmount,
    unitLabel: unitConfig.unitLabel,
    checkInId: checkIn?.id ?? null,
    version: typeof checkIn?.version === "number" ? checkIn.version : null,
    updatedAt: checkIn?.updatedAt ?? null,
  }
}

function revisionsMatch(left: RecordRevision, right: RecordRevision): boolean {
  return (
    left.itemId === right.itemId &&
    left.date === right.date &&
    left.itemTitle === right.itemTitle &&
    left.unitType === right.unitType &&
    left.targetAmount === right.targetAmount &&
    left.unitLabel === right.unitLabel &&
    left.checkInId === right.checkInId &&
    left.version === right.version &&
    left.updatedAt === right.updatedAt
  )
}

function recordContextMatches(
  left: RecordRevision,
  right: RecordRevision
): boolean {
  return (
    left.itemId === right.itemId &&
    left.itemTitle === right.itemTitle &&
    left.unitType === right.unitType &&
    left.targetAmount === right.targetAmount &&
    left.unitLabel === right.unitLabel
  )
}

function computeActionEnergy(
  unitType: HabitUnitType,
  binaryDone: boolean,
  actualAmount: number,
  targetAmount: number
): { computedEnergy: EnergyLevel; completionRatio: number } {
  const effectiveAmount =
    unitType === "BINARY"
      ? binaryDone
        ? 1
        : 0
      : Math.max(0, actualAmount || 0)
  const target = unitType === "BINARY" ? 1 : targetAmount > 0 ? targetAmount : 1
  const completionRatio =
    effectiveAmount === 0 ? 0 : Math.round((effectiveAmount / target) * 100)

  return {
    computedEnergy: resolveActualEnergy(
      unitType,
      effectiveAmount,
      completionRatio
    ),
    completionRatio,
  }
}

function buildShortcutAmounts(targetAmount: number): number[] {
  return Array.from(
    new Set([
      targetAmount >= 2 ? Math.round(targetAmount / 2) : targetAmount / 2,
      targetAmount,
      Math.min(
        MAX_HABIT_ACTUAL_AMOUNT,
        Math.max(targetAmount + 1, Math.round(targetAmount * 1.2))
      ),
    ])
  )
}

function NumericalAmountPanel({
  unitConfig,
  actualAmount,
  amountInput,
  onAmountInputChange,
  computedEnergy,
  completionRatio,
  isRestMode,
  isAmountInvalid,
}: {
  unitConfig: UnitConfig
  actualAmount: number | null
  amountInput: string
  onAmountInputChange: (raw: string) => void
  computedEnergy: EnergyLevel
  completionRatio: number
  isRestMode: boolean
  isAmountInvalid: boolean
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
  const displayUnit = formatLocalizedUnit(
    actualAmount ?? unitConfig.targetAmount,
    unitConfig.unitLabel,
    locale
  )

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Label htmlFor="actual-input" className="text-sm font-medium">
          {dict.action.modal.actualAmountLabel}
        </Label>
        <span className="min-w-0 text-sm tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
          {dict.action.modal.targetBaselinePrefix}
          {unitConfig.targetAmount}{" "}
          {formatLocalizedUnit(
            unitConfig.targetAmount,
            unitConfig.unitLabel,
            locale
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Input
          id="actual-input"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          max={MAX_HABIT_ACTUAL_AMOUNT}
          aria-invalid={isAmountInvalid || undefined}
          aria-describedby={cn(
            "actual-amount-unit",
            isAmountInvalid && "actual-amount-error"
          )}
          value={amountInput}
          onChange={(event) => onAmountInputChange(event.target.value)}
          className="h-16 min-w-[min(100%,10rem)] flex-1 appearance-none rounded-xl text-3xl font-semibold tabular-nums [appearance:textfield] focus-visible:ring-1 sm:text-3xl [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <span
          id="actual-amount-unit"
          className="max-w-full text-sm text-muted-foreground [overflow-wrap:anywhere]"
        >
          {displayUnit}
        </span>
      </div>
      {isAmountInvalid && (
        <p
          id="actual-amount-error"
          className="text-sm text-red-700 dark:text-red-400"
        >
          {dict.action.modal.amountInvalid}
        </p>
      )}
      <div className="grid grid-cols-3 gap-2">
        {shortcutAmounts.map((amount) => (
          <button
            key={amount}
            type="button"
            aria-label={`${amount} ${formatLocalizedUnit(amount, unitConfig.unitLabel, locale)}`}
            aria-pressed={actualAmount === amount}
            onClick={() => onAmountInputChange(String(amount))}
            className={cn(
              "min-h-11 min-w-0 rounded-xl border px-2 py-2 text-sm tabular-nums transition-colors [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              actualAmount === amount
                ? "border-state-complete/50 bg-state-complete/10 font-medium text-state-complete-ink"
                : "border-input text-muted-foreground hover:bg-muted"
            )}
          >
            {amount}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-pressed={isRestMode}
          onClick={() => onAmountInputChange(isRestMode ? "" : "0")}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isRestMode
              ? "bg-state-rest/15 font-medium text-state-rest-ink"
              : "text-muted-foreground hover:bg-muted"
          )}
        >
          <Icons.rest aria-hidden="true" className="h-4 w-4" />
          {dict.action.modal.restToggle}
          {isRestMode && <Icons.check aria-hidden="true" className="h-4 w-4" />}
        </button>
        {actualAmount !== null && !isRestMode && (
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
          id={done ? "binary-done-option" : "binary-rest-option"}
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
  streakCount,
  todayPlan,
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
  streakCount: number
  todayPlan?: string | null
}) {
  const { dict, format } = useI18n()
  const presets = [
    dict.action.modal.restReason.presets.sickness,
    dict.action.modal.restReason.presets.timeConflict,
    dict.action.modal.restReason.presets.lowMood,
    dict.action.modal.restReason.presets.unexpectedEvent,
    dict.action.modal.restReason.presets.intentionalEmpty,
  ]
  const hasCustomRestReason =
    isRestMode &&
    Boolean(restReason) &&
    restReason !== dict.action.modal.restReason.presets.intentionalEmpty &&
    restReason !== dict.action.modal.mapping.restTitle
  const hasExtraDetails = Boolean(notes || nextIntent) || hasCustomRestReason

  return (
    <details
      open={extrasOpen}
      onToggle={(event) => onExtrasOpenChange(event.currentTarget.open)}
      className="group border-t"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {hasExtraDetails
          ? dict.action.modal.extrasFilled
          : streakCount > 0 || todayPlan
            ? dict.action.modal.recordDetails
            : dict.action.modal.extras}
        <Icons.down
          aria-hidden="true"
          className="h-4 w-4 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-4 pb-2 pt-2">
        {streakCount > 0 && (
          <p className="text-sm tabular-nums text-muted-foreground">
            {format(dict.dashboard.habitItem.streakLabel, {
              count: streakCount,
            })}
          </p>
        )}
        {todayPlan && (
          <div className="space-y-1">
            <p className="text-sm font-medium">{dict.action.modal.todayPlan}</p>
            <p className="text-base leading-[1.5] [overflow-wrap:anywhere]">
              {todayPlan}
            </p>
          </div>
        )}
        {isRestMode && (
          <div className="space-y-2">
            <Label className="text-sm">
              {dict.action.modal.restReason.label}
            </Label>
            {restReason && !presets.includes(restReason) && (
              <p className="text-base leading-[1.5] [overflow-wrap:anywhere]">
                {restReason}
              </p>
            )}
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
            maxLength={MAX_NOTES_LENGTH}
            aria-describedby={
              notes.length >= 400 ? "action-notes-count" : undefined
            }
            rows={2}
            className="rounded-xl text-base sm:text-sm"
          />
          {notes.length >= 400 && (
            <p
              id="action-notes-count"
              className="text-right text-xs text-muted-foreground"
            >
              {notes.length}/{MAX_NOTES_LENGTH}
            </p>
          )}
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
  onSaveRefresh = onSuccess,
  saveNewAmountsInBackground = false,
  onMutate,
  dateStr,
  getReturnFocus,
}: RecordActionModalProps) {
  const { dict, locale } = useI18n()
  const unitConfig = React.useMemo(
    () => getHabitRecordingUnit(item, locale),
    [item, locale]
  )

  const [amountInput, setAmountInput] = React.useState("")
  const [binaryDone, setBinaryDone] = React.useState<boolean>(true)
  const [restReason, setRestReason] = React.useState<string>("")
  const [notes, setNotes] = React.useState<string>("")
  const [nextIntent, setNextIntent] = React.useState<string>("")
  const [savingItemIds, setSavingItemIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [announcement, setAnnouncement] = React.useState("")
  const [extrasOpen, setExtrasOpen] = React.useState(false)
  const [baselineRevision, setBaselineRevision] =
    React.useState<RecordRevision | null>(null)
  const titleRef = React.useRef<HTMLHeadingElement>(null)
  const mutationsInFlight = React.useRef(new Set<string>())
  const postMutationKeys = React.useRef(new Map<string, ClientMutationKey>())
  const submittedDrafts = React.useRef(new Map<string, SubmittedDraft>())
  const deleteMutationKeyRef = React.useRef<ClientMutationKey | null>(null)
  const currentItemIdRef = React.useRef(item?.id)
  const openRef = React.useRef(open)
  const previousOpenRef = React.useRef(false)
  const hydratedItemIdRef = React.useRef<string | null>(null)
  const intentionalRestReason =
    dict.action.modal.restReason.presets.intentionalEmpty
  const legacyDefaultRestReason = dict.action.modal.mapping.restTitle
  const currentDate = dateStr || getBrowserToday()

  currentItemIdRef.current = item?.id
  openRef.current = open

  const hydrateFromItem = React.useCallback(
    (nextItem: TodayItemDTO, nextDate = currentDate) => {
      const checkIn = nextItem.todayCheckIn
      const isRest = checkIn?.status === "REST"
      const legacyMeasuredAmount =
        unitConfig.unitType !== "BINARY" &&
        typeof checkIn?.completionRate === "number"
          ? Math.min(
              MAX_HABIT_ACTUAL_AMOUNT,
              Math.max(
                0,
                (checkIn.completionRate / 100) * unitConfig.targetAmount
              )
            )
          : null
      setAmountInput(
        isRest
          ? "0"
          : typeof checkIn?.actualAmount === "number"
            ? String(checkIn.actualAmount)
            : legacyMeasuredAmount !== null
              ? String(Number(legacyMeasuredAmount.toFixed(2)))
              : ""
      )
      setBinaryDone(!isRest)
      const storedRestReason = checkIn?.restReasonTag
        ? formatLocalizedRestReason(checkIn.restReasonTag, locale)
        : ""
      const normalizedRestReason =
        storedRestReason === legacyDefaultRestReason
          ? intentionalRestReason
          : storedRestReason
      setRestReason(normalizedRestReason)
      const hasCustomRestReason =
        isRest &&
        Boolean(normalizedRestReason) &&
        normalizedRestReason !== intentionalRestReason
      setExtrasOpen(
        Boolean(checkIn?.notes || checkIn?.nextIntent || hasCustomRestReason)
      )
      setNotes(checkIn?.notes || "")
      setNextIntent(checkIn?.nextIntent || "")
      setAnnouncement("")
      setBaselineRevision(getRecordRevision(nextItem, nextDate, unitConfig))
    },
    [
      currentDate,
      intentionalRestReason,
      legacyDefaultRestReason,
      locale,
      unitConfig,
    ]
  )

  React.useLayoutEffect(() => {
    const justOpened =
      open &&
      (!previousOpenRef.current || hydratedItemIdRef.current !== item?.id)
    previousOpenRef.current = open
    if (!item || !open || !justOpened) return
    hydratedItemIdRef.current = item.id
    const draft = submittedDrafts.current.get(item.id)
    if (draft) {
      setAmountInput(draft.amount)
      setRestReason(draft.restReason)
      setNotes(draft.notes)
      setNextIntent(draft.nextIntent)
      setExtrasOpen(draft.extrasOpen)
      setBaselineRevision(draft.revision)
      setAnnouncement(draft.error ?? "")
      return
    }
    hydrateFromItem(item, currentDate)
  }, [currentDate, hydrateFromItem, item, open])

  const nextRevision = item
    ? getRecordRevision(item, currentDate, unitConfig)
    : null
  const isCompatibleNewDay =
    nextRevision !== null &&
    baselineRevision !== null &&
    nextRevision.date !== baselineRevision.date &&
    nextRevision.checkInId === null &&
    recordContextMatches(nextRevision, baselineRevision)
  React.useEffect(() => {
    if (!open || !nextRevision || !isCompatibleNewDay) return
    setBaselineRevision(nextRevision)
    setAnnouncement(
      locale === "zh"
        ? "日期已切换到新的一天。你的输入仍保留，请确认后再次保存。"
        : "The date changed to a new day. Your input is still here. Review it and save again."
    )
  }, [nextRevision, isCompatibleNewDay, locale, open])

  if (!item) return null

  const isLoading = savingItemIds.has(item.id)
  const isCurrentDialog = () =>
    openRef.current && currentItemIdRef.current === item.id
  const startMutation = () => {
    if (mutationsInFlight.current.has(item.id)) return false
    mutationsInFlight.current.add(item.id)
    setSavingItemIds(new Set(mutationsInFlight.current))
    setAnnouncement(dict.common.status.saving)
    return true
  }
  const finishMutation = () => {
    mutationsInFlight.current.delete(item.id)
    setSavingItemIds(new Set(mutationsInFlight.current))
  }

  const currentRevision = getRecordRevision(item, currentDate, unitConfig)
  const hasExternalUpdate =
    open &&
    baselineRevision !== null &&
    baselineRevision.itemId === item.id &&
    !revisionsMatch(baselineRevision, currentRevision) &&
    !isCompatibleNewDay
  const writeRevision =
    !isCompatibleNewDay &&
    baselineRevision !== null &&
    baselineRevision.itemId === item.id
      ? baselineRevision
      : currentRevision
  const hasAmount = amountInput.trim() !== ""
  const numericAmount = Number(amountInput)
  const isAmountInvalid =
    hasAmount &&
    (!Number.isFinite(numericAmount) ||
      numericAmount < 0 ||
      numericAmount > MAX_HABIT_ACTUAL_AMOUNT)
  const actualAmount =
    unitConfig.unitType === "BINARY"
      ? Number(binaryDone)
      : hasAmount && !isAmountInvalid
        ? numericAmount
        : null
  const { computedEnergy, completionRatio } = computeActionEnergy(
    unitConfig.unitType,
    binaryDone,
    actualAmount ?? 0,
    unitConfig.targetAmount
  )
  const isRestMode = actualAmount === 0

  const handleSave = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    if (actualAmount === null || hasExternalUpdate) return
    if (notes.length > MAX_NOTES_LENGTH) {
      toast({
        title: dict.action.modal.reflection.tooLong,
        variant: "destructive",
      })
      return
    }
    if (!startMutation()) return
    const closeOnSubmit =
      saveNewAmountsInBackground &&
      onMutate !== undefined &&
      unitConfig.unitType !== "BINARY" &&
      !item.todayCheckIn

    if (closeOnSubmit) {
      submittedDrafts.current.set(item.id, {
        revision: writeRevision,
        amount: amountInput,
        restReason,
        notes,
        nextIntent,
        extrasOpen,
      })
      triggerHaptic("light")
      onOpenChange(false)
    }
    try {
      const targetDate = dateStr || getBrowserToday()
      const input = {
        date: targetDate,
        expectedCheckInId: writeRevision.checkInId,
        expectedVersion: writeRevision.version,
        expectedUpdatedAt: writeRevision.updatedAt,
        actualAmount,
        restReasonTag: isRestMode ? restReason || intentionalRestReason : null,
        notes: notes.trim() || undefined,
        nextIntent: nextIntent.trim() || undefined,
        locale,
      }
      const mutation = getOrCreateClientMutation(
        postMutationKeys.current.get(item.id) ?? null,
        JSON.stringify({ targetDate, itemId: item.id, input })
      )
      postMutationKeys.current.set(item.id, mutation)
      const save = async () => {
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
          { timeoutMs: 5_000 }
        )
        await throwIfCheckInConflict(res)
        if (!res.ok) throw new Error(dict.common.notifications.saveFailed)
        const { streaks, date, ...checkIn } = await res.json()
        return checkInPatch(item, date || targetDate, checkIn, streaks)
      }

      if (onMutate) {
        const optimistic = closeOnSubmit
          ? checkInPatch(item, targetDate, {
              id: `pending-${item.id}`,
              ...deriveHabitCheckIn({ ...item, ...unitConfig }, input, locale),
            })
          : {}
        await onMutate(item, optimistic, save)
      } else {
        await save()
      }
      postMutationKeys.current.delete(item.id)
      submittedDrafts.current.delete(item.id)
      if (!closeOnSubmit) triggerHaptic("success")
      if (isCurrentDialog()) {
        setAnnouncement(dict.action.modal.saved)
        onOpenChange(false)
      }

      // The mutation response is authoritative. Refresh the rest of the
      // dashboard after success so network latency cannot hold the sheet open.
      const refreshDashboard = async () => {
        const refreshed = await Promise.resolve()
          .then(onSaveRefresh)
          .catch(() => false)
        if (refreshed !== false) return
        toast({
          title: dict.action.modal.saved,
          description: dict.common.notifications.networkError,
          action: (
            <ToastAction
              altText={dict.dashboard.habitItem.retryRefresh}
              onClick={() => void refreshDashboard()}
            >
              {dict.dashboard.habitItem.retryRefresh}
            </ToastAction>
          ),
        })
      }
      void refreshDashboard()
    } catch (error: unknown) {
      if (
        error instanceof CheckInMutationConflictError &&
        error.code === "DATE_CHANGED"
      ) {
        postMutationKeys.current.delete(item.id)
        const refreshed = await onSuccess()
        await waitForDomCommit()
        if (isCurrentDialog()) {
          setAnnouncement(
            locale === "zh"
              ? "日期已切换到新的一天。你的输入仍保留，请确认后再次保存。"
              : "The date changed to a new day. Your input is still here. Review it and save again."
          )
        }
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
                  void onSuccess()
                }}
              >
                {dict.dashboard.habitItem.retryRefresh}
              </ToastAction>
            ) : undefined,
        })
        return
      }
      if (isStaleCheckInConflict(error)) {
        postMutationKeys.current.delete(item.id)
        const refreshed = await onSuccess()
        await waitForDomCommit()
        if (isCurrentDialog()) {
          onOpenChange(false)
        }
        toast({
          title: dict.dashboard.habitItem.staleUpdateConflict,
          description:
            refreshed === false
              ? dict.dashboard.habitItem.staleUpdateRefreshFailed
              : dict.dashboard.habitItem.staleUpdateRefreshSucceeded,
          variant: "destructive",
          action:
            refreshed === false ? (
              <ToastAction
                altText={dict.dashboard.habitItem.retryRefresh}
                onClick={() => {
                  void onSuccess()
                }}
              >
                {dict.dashboard.habitItem.retryRefresh}
              </ToastAction>
            ) : undefined,
        })
        return
      }

      const description =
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
                ? "这次请求与先前的保存不一致，请关闭后重新打开再试。"
                : "This request no longer matches the previous save. Close and reopen the record first."
          : error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.saveFailed
      const draft = submittedDrafts.current.get(item.id)
      if (draft) draft.error = description
      if (isCurrentDialog()) setAnnouncement(description)
      toast({
        title: closeOnSubmit
          ? `${dict.common.notifications.saveFailed} · ${item.title}`
          : dict.common.notifications.saveFailed,
        description,
        variant: "destructive",
      })
    } finally {
      finishMutation()
    }
  }

  const handleRemoveTodayCheckIn = async () => {
    if (!startMutation()) return
    const targetDate = dateStr || getBrowserToday()
    try {
      const mutation = getOrCreateClientMutation(
        deleteMutationKeyRef.current,
        JSON.stringify({
          targetDate,
          itemId: item.id,
          operation: "DELETE",
          expectedCheckInId: writeRevision.checkInId,
          expectedVersion: writeRevision.version,
          expectedUpdatedAt: writeRevision.updatedAt,
        })
      )
      deleteMutationKeyRef.current = mutation
      const remove = async () => {
        const revisionQuery = [
          writeRevision.checkInId
            ? `expectedCheckInId=${encodeURIComponent(writeRevision.checkInId)}`
            : null,
          typeof writeRevision.version === "number"
            ? `expectedVersion=${encodeURIComponent(String(writeRevision.version))}`
            : `expectedUpdatedAt=${encodeURIComponent(
                writeRevision.updatedAt ?? ""
              )}`,
        ]
          .filter(Boolean)
          .join("&")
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
          { timeoutMs: 5_000 }
        )
        await throwIfCheckInConflict(res)
        if (!res.ok) throw new Error(dict.common.notifications.updateFailed)
        const { streaks, updatedAt, date } = await res.json()
        return clearCheckInPatch(item, date || targetDate, streaks, updatedAt)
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
      }
      deleteMutationKeyRef.current = null
      triggerHaptic("success")
      if (isCurrentDialog()) {
        setAnnouncement(
          locale === "zh" ? "已撤销今日记录" : "Today's check-in removed"
        )
        onOpenChange(false)
      }
      const successToast = toast({
        title: locale === "zh" ? "已撤销今日记录" : "Today's check-in removed",
        duration: 6_000,
      })
      void Promise.resolve()
        .then(onSaveRefresh)
        .then((refreshed) => {
          if (refreshed === false) {
            successToast.update({
              title:
                locale === "zh" ? "已撤销今日记录" : "Today's check-in removed",
              description: dict.common.notifications.networkError,
              action: (
                <ToastAction
                  altText={dict.dashboard.habitItem.retryRefresh}
                  onClick={() => {
                    void onSuccess()
                  }}
                >
                  {dict.dashboard.habitItem.retryRefresh}
                </ToastAction>
              ),
            })
          }
        })
        .catch(() => {
          successToast.update({
            title:
              locale === "zh" ? "已撤销今日记录" : "Today's check-in removed",
            description: dict.common.notifications.networkError,
          })
        })
    } catch (error: unknown) {
      if (
        error instanceof CheckInMutationConflictError &&
        error.code === "DATE_CHANGED"
      ) {
        deleteMutationKeyRef.current = null
        const refreshed = await onSuccess()
        await waitForDomCommit()
        if (openRef.current && currentItemIdRef.current === item.id) {
          onOpenChange(false)
        }
        toast({
          title: dict.common.notifications.dateChangedTitle,
          description:
            refreshed === false
              ? dict.common.notifications.dateChangedRefreshFailed
              : dict.common.notifications.dateChangedDeleteDescription,
          action:
            refreshed === false ? (
              <ToastAction
                altText={dict.dashboard.habitItem.retryRefresh}
                onClick={() => {
                  void onSuccess()
                }}
              >
                {dict.dashboard.habitItem.retryRefresh}
              </ToastAction>
            ) : undefined,
        })
        return
      }
      if (isStaleCheckInConflict(error)) {
        deleteMutationKeyRef.current = null
        const refreshed = await onSuccess()
        await waitForDomCommit()
        if (openRef.current && currentItemIdRef.current === item.id) {
          onOpenChange(false)
        }
        toast({
          title: dict.dashboard.habitItem.staleUpdateConflict,
          description:
            refreshed === false
              ? dict.dashboard.habitItem.staleUpdateRefreshFailed
              : dict.dashboard.habitItem.staleUpdateRefreshSucceeded,
          variant: "destructive",
          action:
            refreshed === false ? (
              <ToastAction
                altText={dict.dashboard.habitItem.retryRefresh}
                onClick={() => {
                  void onSuccess()
                }}
              >
                {dict.dashboard.habitItem.retryRefresh}
              </ToastAction>
            ) : undefined,
        })
        return
      }

      const description =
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
                ? "这次请求与先前的保存不一致，请关闭后重新打开再试。"
                : "This request no longer matches the previous change. Close and reopen the record first."
          : error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.updateFailed
      setAnnouncement(description)
      toast({
        title: dict.common.notifications.updateFailed,
        description,
        variant: "destructive",
      })
    } finally {
      finishMutation()
    }
  }

  const handleLoadLatest = () => {
    submittedDrafts.current.delete(item.id)
    postMutationKeys.current.delete(item.id)
    hydrateFromItem(item, currentDate)
    setAnnouncement(
      locale === "zh"
        ? "已载入最新记录，可以继续编辑。"
        : "The latest record is loaded. You can continue editing."
    )
    window.requestAnimationFrame(() => {
      const target =
        unitConfig.unitType !== "BINARY"
          ? document.getElementById("actual-input")
          : document.getElementById("binary-done-option")
      target?.focus({ preventScroll: true })
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        getReturnFocus={getReturnFocus}
        overlayClassName="duration-100 data-[state=closed]:!animate-none"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          titleRef.current?.focus({ preventScroll: true })
        }}
        className="bottom-0 top-auto flex max-h-[calc(100dvh-0.5rem)] w-full translate-y-0 flex-col overflow-hidden rounded-b-none rounded-t-2xl data-[state=closed]:!animate-none data-[state=open]:!animate-none sm:bottom-auto sm:top-1/2 sm:w-[calc(100%-1rem)] sm:max-w-[420px] sm:-translate-y-1/2 sm:rounded-2xl"
      >
        <form onSubmit={handleSave} className="contents">
          <DialogHeader className="shrink-0 pr-10 text-left">
            <DialogTitle
              ref={titleRef}
              tabIndex={-1}
              className="text-ui-title font-semibold outline-none [overflow-wrap:anywhere]"
            >
              {item.title}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {dict.action.modal.description}
            </DialogDescription>
          </DialogHeader>
          {hasExternalUpdate && (
            <div
              role="alert"
              className="shrink-0 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-900 dark:text-amber-200"
            >
              <p>{dict.action.modal.externalUpdate}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLoadLatest}
                className="mt-2 min-h-11 border-amber-600/35 bg-background/70"
              >
                {dict.action.modal.loadLatest}
              </Button>
            </div>
          )}
          <p
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="sr-only"
          >
            {announcement}
          </p>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain py-1">
            {unitConfig.unitType !== "BINARY" ? (
              <NumericalAmountPanel
                unitConfig={unitConfig}
                actualAmount={actualAmount}
                amountInput={amountInput}
                onAmountInputChange={setAmountInput}
                computedEnergy={computedEnergy}
                completionRatio={completionRatio}
                isRestMode={isRestMode}
                isAmountInvalid={isAmountInvalid}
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
              streakCount={item.rhythmStreak ?? item.actionStreak ?? 0}
              todayPlan={
                item.tomorrowHint ||
                (!item.todayCheckIn ? item.recommendedAction : null)
              }
            />

            {item.toolLinks.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {item.toolLinks.map((tool) => {
                  const safeUrl = getSafeExternalUrl(tool.url)
                  if (!safeUrl) return null
                  return (
                    <a
                      key={tool.id}
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground hover:bg-muted"
                    >
                      <Icons.externalLink
                        aria-hidden="true"
                        className="h-4 w-4"
                      />
                      {tool.title}
                    </a>
                  )
                })}
              </div>
            )}
          </div>
          <DialogFooter className="shrink-0 flex-col gap-2 border-t pb-[env(safe-area-inset-bottom)] pt-3 sm:flex-col sm:space-x-0 sm:pb-0">
            <Button
              type="submit"
              disabled={isLoading || actualAmount === null || hasExternalUpdate}
              className={cn(
                "h-12 w-full rounded-xl disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100",
                isRestMode
                  ? "bg-state-rest text-state-rest-foreground hover:bg-state-rest hover:shadow-sm"
                  : "bg-state-complete-solid text-state-complete-foreground hover:bg-state-complete-solid/90"
              )}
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
                disabled={isLoading || hasExternalUpdate}
                className="min-h-11 w-full rounded-xl text-sm text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
              >
                {locale === "zh" ? "撤销今日记录" : "Remove today's log"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
