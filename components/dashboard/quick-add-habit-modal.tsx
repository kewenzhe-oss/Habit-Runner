"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ItemPriority, Layer } from "@/types"

import { fetchWithNetworkRetry } from "@/lib/api/fetch"
import { NetworkRequestError } from "@/lib/api/fetch-error"
import { buildSignInUrl } from "@/lib/auth-redirect"
import { MAX_HABIT_ACTUAL_AMOUNT } from "@/lib/config/habit"
import {
  ensureCustomCategoryId,
  formatOffsetCalendarDate,
  resolveCategoryName,
  validateItemFormFields,
} from "@/lib/domain/item-form"
import {
  buildQuickAddItemPayload,
  QuickAddFrequency,
  QuickAddItemType,
  QuickAddUnitType,
} from "@/lib/domain/quick-add-item"
import { useI18n } from "@/lib/i18n"
import {
  readPendingNewItem,
  savePendingNewItem,
  saveQuickAddTransfer,
} from "@/lib/pending-new-item"
import { itemCreateSchema } from "@/lib/validations/item"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/use-toast"
import { QuickAddAdvancedOptions } from "@/components/dashboard/quick-add-advanced-options"
import { Icons } from "@/components/icons"
import {
  FormCategoryOption,
  HabitFrequencySelector,
  HabitUnitTypeButtons,
  ItemTypeSelector,
} from "@/components/items/item-form-sections"

export type HabitUnitType = QuickAddUnitType

interface QuickAddHabitModalProps {
  isAuthenticated: boolean
  onSuccess: () => void
  trigger?: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  getReturnFocus?: () => HTMLElement | null | undefined
}

async function submitQuickAddToServer(
  payload: ReturnType<typeof buildQuickAddItemPayload>,
  locale: "zh" | "en",
  fallbackError: string
): Promise<"saved" | "unauthorized"> {
  const res = await fetchWithNetworkRetry(
    "/api/items",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    { retryCount: 0 }
  )

  if (res.status === 401) {
    if (!savePendingNewItem(payload)) {
      throw new Error(
        locale === "zh"
          ? "无法暂存填写内容，请允许浏览器使用本地存储后重试。"
          : "Your draft could not be saved. Allow local browser storage and try again."
      )
    }
    return "unauthorized"
  }

  if (!res.ok) {
    const issues = res.status === 422 ? await res.json() : null
    const message = Array.isArray(issues)
      ? issues
          .slice(0, 3)
          .map((issue) => issue.message)
          .join(" · ")
      : fallbackError
    throw new Error(message)
  }

  return "saved"
}

export function QuickAddHabitModal({
  isAuthenticated,
  onSuccess,
  trigger,
  open: controlledOpen,
  onOpenChange,
  getReturnFocus,
}: QuickAddHabitModalProps) {
  const router = useRouter()
  const { dict, locale } = useI18n()
  const [isLoading, setIsLoading] = React.useState(false)
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false)
  const open = controlledOpen ?? uncontrolledOpen
  const updateOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (controlledOpen === undefined) {
        setUncontrolledOpen(nextOpen)
      }
      onOpenChange?.(nextOpen)
    },
    [controlledOpen, onOpenChange]
  )
  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && isLoading) return
      updateOpen(nextOpen)
    },
    [isLoading, updateOpen]
  )
  const closeAfterSave = React.useCallback(
    () => updateOpen(false),
    [updateOpen]
  )
  const [type, setType] = React.useState<QuickAddItemType>("HABIT")
  const [advancedOpen, setAdvancedOpen] = React.useState(false)
  const [validationError, setValidationError] =
    React.useState<ReturnType<typeof validateItemFormFields>>(null)
  const titleInputRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (open) {
      setValidationError(null)
    }
  }, [open])

  // Core Quick Add Fields
  const [title, setTitle] = React.useState("")
  const [priority, setPriority] = React.useState<ItemPriority>("NORMAL")
  const [unitType, setUnitType] = React.useState<HabitUnitType>("TIME")
  const [targetAmount, setTargetAmount] = React.useState("20")
  const [dueDate, setDueDate] = React.useState("")
  const [selectedLayer, setSelectedLayer] = React.useState<Layer>("LIFE")

  // Advanced / Optional Fields
  const [whyPrompt, setWhyPrompt] = React.useState("")
  const [triggerCue, setTriggerCue] = React.useState("")
  const [targetFrequency, setTargetFrequency] =
    React.useState<QuickAddFrequency>("DAILY")
  const [unitLabel, setUnitLabel] = React.useState(
    locale === "zh" ? "分钟" : "minutes"
  )
  React.useEffect(() => {
    setUnitLabel((current) => {
      if (current === "分钟" || current === "minutes") {
        return locale === "zh" ? "分钟" : "minutes"
      }
      if (current === "个" || current === "items") {
        return locale === "zh" ? "个" : "items"
      }
      return current
    })
  }, [locale])
  const [contextTags, setContextTags] = React.useState("")
  const [highRiskWindow, setHighRiskWindow] = React.useState("")
  const [todoRecurring, setTodoRecurring] = React.useState<
    "ONCE" | "WEEKLY" | "MONTHLY"
  >("ONCE")
  const [categories, setCategories] = React.useState<FormCategoryOption[]>([])
  const [selectedCategoryName, setSelectedCategoryName] = React.useState("")
  const [customCatInput, setCustomCatInput] = React.useState("")
  const [toolUrl, setToolUrl] = React.useState("")

  const fetchCategories = React.useCallback(async () => {
    try {
      const res = await fetch("/api/categories")
      if (res.ok) {
        const data = await res.json()
        setCategories(data)
        if (data.length > 0) {
          setSelectedCategoryName((selected) => selected || data[0].name)
        }
      }
    } catch (e) {
      console.error("Failed to load categories", e)
    }
  }, [])

  React.useEffect(() => {
    if (!open) return
    fetchCategories()
    const pending = readPendingNewItem()
    if (pending.status === "expired") {
      toast({
        title: dict.form.pending.expiredTitle,
        description: dict.form.pending.expiredDescription,
      })
    } else if (pending.status === "invalid") {
      toast({
        title: dict.form.pending.invalidTitle,
        description: dict.form.pending.invalidDescription,
      })
    }
  }, [dict.form.pending, fetchCategories, open])

  const resetForm = () => {
    setTitle("")
    setPriority("NORMAL")
    setWhyPrompt("")
    setSelectedLayer("LIFE")
    setSelectedCategoryName(categories[0]?.name || "")
    setCustomCatInput("")
    setToolUrl("")
    setTriggerCue("")
    setTargetFrequency("DAILY")
    setUnitType("TIME")
    setTargetAmount("20")
    setUnitLabel(locale === "zh" ? "分钟" : "minutes")
    setContextTags("")
    setHighRiskWindow("")
    setDueDate("")
    setTodoRecurring("ONCE")
    setAdvancedOpen(false)
    setValidationError(null)
  }

  const buildFormState = () => {
    const finalCategory = resolveCategoryName(
      customCatInput,
      selectedCategoryName,
      locale
    )
    const initialCategoryId = categories.find(
      (category) => category.name === finalCategory
    )?.id
    return {
      locale,
      priority,
      title,
      whyPrompt,
      type,
      layer: selectedLayer,
      finalCategory,
      categoryId: initialCategoryId,
      unitType,
      targetAmount: Number(targetAmount),
      unitLabel,
      targetFrequency,
      triggerCue,
      contextTags,
      highRiskWindow,
      dueDate,
      todoRecurring,
      toolUrl,
    }
  }

  const redirectToSignInWithDraft = (
    payload: ReturnType<typeof buildQuickAddItemPayload>
  ) => {
    const saved = savePendingNewItem(payload)
    if (!saved) {
      toast({
        title:
          locale === "zh"
            ? "暂时无法保存填写内容"
            : "Unable to keep this draft",
        description:
          locale === "zh"
            ? "请允许浏览器使用本地存储后再试。"
            : "Allow local browser storage and try again.",
        variant: "destructive",
      })
      return false
    }
    closeAfterSave()
    router.push(buildSignInUrl("/items/new?restore=1"))
    return true
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading) return
    const validationError = validateItemFormFields({
      title,
      type,
      unitType,
      targetAmount,
      toolUrl,
      locale,
      titleRequiredMessage: dict.common.notifications.titleRequired,
    })
    if (validationError) {
      setValidationError(validationError)
      const fieldId =
        validationError.field === "title"
          ? "quick-item-title"
          : validationError.field === "targetAmount"
            ? "quick-target-amount"
            : "advanced-tool-url"
      if (validationError.field === "toolUrl") {
        setAdvancedOpen(true)
      }
      window.setTimeout(() => {
        document.getElementById(fieldId)?.focus()
      }, 0)
      return
    }
    setValidationError(null)

    const formState = buildFormState()
    const initialPayload = buildQuickAddItemPayload(formState)
    const validation = itemCreateSchema.safeParse(initialPayload)
    if (!validation.success) {
      return toast({
        title:
          locale === "zh" ? "有些内容需要调整" : "Some fields need attention",
        description: validation.error.issues
          .slice(0, 3)
          .map((issue) => issue.message)
          .join(" · "),
        variant: "destructive",
      })
    }

    setIsLoading(true)
    if (!isAuthenticated) {
      if (!redirectToSignInWithDraft(validation.data)) {
        setIsLoading(false)
      }
      return
    }

    try {
      const categoryId = await ensureCustomCategoryId(
        customCatInput,
        formState.categoryId
      )
      const payload = buildQuickAddItemPayload({ ...formState, categoryId })
      const outcome = await submitQuickAddToServer(
        payload,
        locale,
        dict.common.notifications.saveFailed
      )
      if (outcome === "unauthorized") {
        closeAfterSave()
        router.push(buildSignInUrl("/items/new?restore=1"))
        return
      }

      toast({
        title: locale === "zh" ? "承诺已保存" : "Promise saved",
        description: `“${title.trim()}” ${locale === "zh" ? "已加入你的行动列表。" : "has been added to your actions."}`,
      })
      resetForm()
      closeAfterSave()
      onSuccess()
    } catch (error: unknown) {
      toast({
        title: dict.common.notifications.saveFailed,
        description:
          error instanceof NetworkRequestError
            ? dict.common.notifications.networkError
            : error instanceof Error
              ? error.message
              : dict.common.notifications.saveFailed,
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleTransferToFullPage = (event: React.MouseEvent) => {
    if (isLoading) {
      event.preventDefault()
      return
    }
    const payload = buildQuickAddItemPayload(buildFormState())
    const invalidTarget =
      type === "HABIT" &&
      unitType !== "BINARY" &&
      (!Number.isFinite(Number(targetAmount)) ||
        Number(targetAmount) <= 0 ||
        Number(targetAmount) > MAX_HABIT_ACTUAL_AMOUNT)

    if (
      invalidTarget ||
      !saveQuickAddTransfer(payload, customCatInput.trim())
    ) {
      event.preventDefault()
      toast({
        title:
          locale === "zh"
            ? "无法带入当前内容"
            : "Could not transfer your draft",
        description:
          locale === "zh"
            ? "请检查填写内容，并允许浏览器使用本地存储后重试。"
            : "Check your entries and allow browser storage, then try again.",
        variant: "destructive",
      })
      return
    }
    closeAfterSave()
  }

  const titleLabel =
    type === "HABIT"
      ? dict.form.fields.habitName
      : type === "QUIT_HABIT"
        ? dict.form.fields.quitName
        : dict.form.fields.todoName
  const titlePlaceholder =
    type === "HABIT"
      ? dict.form.fields.habitPlaceholder
      : type === "QUIT_HABIT"
        ? dict.form.fields.quitPlaceholder
        : dict.form.fields.todoPlaceholder
  const submitLabel =
    type === "HABIT"
      ? dict.form.fields.addHabit
      : type === "QUIT_HABIT"
        ? dict.form.fields.addQuitHabit
        : dict.form.fields.addTodo

  const dueDatePresets = [
    { offset: 0, label: dict.form.fields.quickToday },
    { offset: 1, label: dict.form.fields.quickTomorrow },
    { offset: 3, label: dict.form.fields.quick3Days },
    { offset: 7, label: dict.form.fields.quick1Week },
  ]

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {(controlledOpen === undefined || trigger) && (
        <DialogTrigger asChild>
          {trigger || (
            <Button size="sm" className="gap-1.5 shadow-sm">
              <Icons.add className="h-4 w-4" />
              <span>{dict.nav.actions.addItem}</span>
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent
        getReturnFocus={getReturnFocus}
        closeDisabled={isLoading}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          titleInputRef.current?.focus({ preventScroll: true })
        }}
        className="bottom-0 top-auto flex max-h-[calc(100dvh-0.5rem)] w-full translate-y-0 flex-col overflow-hidden rounded-b-none rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] sm:bottom-auto sm:top-1/2 sm:w-[calc(100%-1rem)] sm:max-w-[460px] sm:-translate-y-1/2 sm:rounded-lg sm:pb-6"
      >
        <form
          autoComplete="off"
          noValidate
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-col"
        >
          <DialogHeader className="shrink-0 space-y-1 pb-2 pr-10 text-left">
            <DialogTitle className="text-lg font-bold leading-snug">
              {dict.form.fields.quickAddTitle}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {dict.form.fields.quickAddSubtitle}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto overscroll-contain py-2">
            <div className="space-y-1.5">
              <Label
                htmlFor="quick-item-title"
                className="text-sm font-semibold text-foreground"
              >
                {titleLabel}
              </Label>
              <Input
                ref={titleInputRef}
                id="quick-item-title"
                name="quick-item-title"
                autoComplete="off"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  if (validationError?.field === "title") {
                    setValidationError(null)
                  }
                }}
                placeholder={titlePlaceholder}
                required
                maxLength={64}
                aria-invalid={validationError?.field === "title" || undefined}
                aria-describedby={
                  validationError?.field === "title"
                    ? "quick-item-title-error"
                    : undefined
                }
                className="min-h-11 text-base sm:text-sm"
              />
              {validationError?.field === "title" && (
                <p
                  id="quick-item-title-error"
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-400"
                >
                  {validationError.message}
                </p>
              )}
            </div>

            <ItemTypeSelector
              value={type}
              onChange={setType}
              variant="compact"
            />

            {type === "HABIT" && (
              <>
                <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-3">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-semibold text-foreground">
                      {dict.form.fields.unitTypeTitle}
                    </div>
                  </div>
                  <HabitUnitTypeButtons
                    value={unitType}
                    onSelect={(nextUnit) => {
                      setUnitType(nextUnit)
                      if (nextUnit === "TIME") {
                        setUnitLabel(locale === "zh" ? "分钟" : "minutes")
                      } else if (nextUnit === "COUNT") {
                        setUnitLabel(locale === "zh" ? "个" : "items")
                      }
                    }}
                  />
                  {unitType !== "BINARY" && (
                    <div className="space-y-1.5 pt-1">
                      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                        <Label
                          htmlFor="quick-target-amount"
                          className="whitespace-nowrap text-sm font-semibold text-foreground"
                        >
                          {dict.form.fields.targetAmount}
                        </Label>
                        <div className="flex min-h-11 min-w-0 items-center rounded-md border border-input bg-background focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
                          <Input
                            id="quick-target-amount"
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            max={MAX_HABIT_ACTUAL_AMOUNT}
                            step="any"
                            required
                            value={targetAmount}
                            onChange={(e) => {
                              setTargetAmount(e.target.value)
                              if (validationError?.field === "targetAmount") {
                                setValidationError(null)
                              }
                            }}
                            aria-invalid={
                              validationError?.field === "targetAmount" ||
                              undefined
                            }
                            aria-describedby={
                              validationError?.field === "targetAmount"
                                ? "quick-target-unit quick-target-amount-error"
                                : "quick-target-unit"
                            }
                            className="h-11 min-w-0 flex-1 border-0 bg-transparent px-3 text-base font-semibold shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 sm:text-sm"
                          />
                          <span
                            id="quick-target-unit"
                            className="max-w-[55%] shrink-0 break-words px-3 py-1 text-right text-sm leading-tight text-muted-foreground"
                          >
                            {unitLabel ||
                              (unitType === "TIME"
                                ? locale === "zh"
                                  ? "分钟"
                                  : "minutes"
                                : locale === "zh"
                                  ? "个"
                                  : "items")}
                          </span>
                        </div>
                      </div>
                      {validationError?.field === "targetAmount" && (
                        <p
                          id="quick-target-amount-error"
                          role="alert"
                          className="text-xs text-red-700 dark:text-red-400"
                        >
                          {validationError.message}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <HabitFrequencySelector
                  value={targetFrequency}
                  onChange={setTargetFrequency}
                  variant="compact"
                />
              </>
            )}

            {type === "TODO" && (
              <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-3">
                <div className="flex items-center justify-between">
                  <Label
                    htmlFor="quick-due-date"
                    className="text-sm font-semibold text-foreground"
                  >
                    {dict.form.fields.dueDate}
                  </Label>
                </div>
                <Input
                  id="quick-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-11 bg-background text-base sm:text-sm"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {dueDatePresets.map((preset) => (
                    <button
                      key={preset.offset}
                      type="button"
                      onClick={() =>
                        setDueDate(formatOffsetCalendarDate(preset.offset))
                      }
                      className="min-h-11 rounded-lg border border-border/60 bg-background px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <QuickAddAdvancedOptions
              type={type}
              priority={priority}
              onPriorityChange={setPriority}
              selectedLayer={selectedLayer}
              onLayerChange={setSelectedLayer}
              whyPrompt={whyPrompt}
              onWhyPromptChange={setWhyPrompt}
              triggerCue={triggerCue}
              onTriggerCueChange={setTriggerCue}
              unitType={unitType}
              unitLabel={unitLabel}
              onUnitLabelChange={setUnitLabel}
              contextTags={contextTags}
              onContextTagsChange={setContextTags}
              highRiskWindow={highRiskWindow}
              onHighRiskWindowChange={setHighRiskWindow}
              todoRecurring={todoRecurring}
              onTodoRecurringChange={setTodoRecurring}
              categories={categories}
              selectedCategoryName={selectedCategoryName}
              customCatInput={customCatInput}
              onSelectCategory={(name) => {
                setSelectedCategoryName(name)
                setCustomCatInput("")
              }}
              onCustomCatChange={setCustomCatInput}
              toolUrl={toolUrl}
              onToolUrlChange={(value) => {
                setToolUrl(value)
                if (validationError?.field === "toolUrl") {
                  setValidationError(null)
                }
              }}
              toolUrlError={
                validationError?.field === "toolUrl"
                  ? validationError.message
                  : null
              }
              open={advancedOpen}
              onOpenChange={setAdvancedOpen}
              disabled={isLoading}
              footer={
                <Link
                  href="/items/new?draft=1"
                  onClick={handleTransferToFullPage}
                  aria-disabled={isLoading || undefined}
                  className="inline-flex min-h-11 w-full items-center justify-between rounded-md px-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 aria-disabled:pointer-events-none aria-disabled:opacity-50"
                >
                  <span>{dict.form.fields.linkAdvancedPage}</span>
                  <Icons.next className="h-4 w-4" />
                </Link>
              }
            />
          </div>

          <DialogFooter className="-mx-4 -mb-4 flex shrink-0 flex-row items-center justify-end gap-2.5 border-t bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => {
                setOpen(false)
              }}
              disabled={isLoading}
            >
              {dict.common.actions.cancel}
            </Button>
            <Button
              type="submit"
              size="sm"
              className="min-h-11"
              disabled={isLoading}
            >
              {isLoading && (
                <Icons.spinner className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              )}
              <span>
                {isAuthenticated
                  ? submitLabel
                  : locale === "zh"
                    ? "登录并保存"
                    : "Sign in to save"}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
