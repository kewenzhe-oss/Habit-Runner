"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ItemDetailDTO, ItemPriority, Layer } from "@/types"

import { MAX_HABIT_ACTUAL_AMOUNT } from "@/lib/config/habit"
import { getDefaultDomainExample } from "@/lib/defaultDomainExamples"
import {
  ensureCustomCategoryId,
  frequencyFromDays,
  inferInitialUnitConfig,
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
  clearPendingNewItem,
  clearQuickAddTransfer,
  PendingNewItemPayload,
} from "@/lib/pending-new-item"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"
import {
  CategoryPickerField,
  FormCategoryOption,
  HabitFrequencySelector,
  HabitUnitTypeButtons,
  ItemTypeSelector,
  LayerSelector,
  QuitHabitFields,
  TodoRecurrenceSelector,
} from "@/components/items/item-form-sections"
import { ItemPrioritySelector } from "@/components/items/item-priority-selector"
import { RecommendedToolUrlField } from "@/components/items/recommended-tool-url-field"

export type HabitUnitType = QuickAddUnitType

interface ItemFormProps {
  initialDraft?: PendingNewItemPayload
  initialCustomCategory?: string
  initialItem?: ItemDetailDTO
  mode: "create" | "edit"
}

export function ItemForm({
  initialDraft,
  initialItem,
  mode,
  initialCustomCategory = "",
}: ItemFormProps) {
  const router = useRouter()
  const { dict, locale } = useI18n()
  const [type, setType] = React.useState<QuickAddItemType>(
    initialItem?.type || initialDraft?.type || "HABIT"
  )
  const [isLoading, setIsLoading] = React.useState(false)
  const [validationError, setValidationError] =
    React.useState<ReturnType<typeof validateItemFormFields>>(null)

  // Shared Fields
  const [priority, setPriority] = React.useState<ItemPriority>(
    initialItem?.priority ?? initialDraft?.priority ?? "NORMAL"
  )
  const [title, setTitle] = React.useState(
    initialItem?.title || initialDraft?.title || ""
  )
  const [whyPrompt, setWhyPrompt] = React.useState(
    initialItem?.whyPrompt || initialDraft?.whyPrompt || ""
  )
  const [layer, setLayer] = React.useState<Layer>(
    initialItem?.layer || initialDraft?.layer || "LIFE"
  )
  const [categories, setCategories] = React.useState<FormCategoryOption[]>([])
  const [selectedCategoryName, setSelectedCategoryName] = React.useState(
    initialItem?.customCategory || initialDraft?.customCategory || ""
  )
  const [customCatInput, setCustomCatInput] = React.useState(
    initialCustomCategory
  )
  const [toolUrl, setToolUrl] = React.useState(
    initialItem?.toolLinks?.[0]?.url || initialDraft?.toolLinks?.[0]?.url || ""
  )

  // Positive Habit Fields
  const [triggerCue, setTriggerCue] = React.useState(
    initialItem?.triggerCue || initialDraft?.triggerCue || ""
  )
  const [targetFrequency, setTargetFrequency] =
    React.useState<QuickAddFrequency>(() =>
      frequencyFromDays(
        initialItem?.frequencyDays || initialDraft?.frequencyDays
      )
    )

  const initialUnitConfig = React.useMemo(
    () => inferInitialUnitConfig(initialItem || initialDraft, locale),
    [initialDraft, initialItem, locale]
  )
  const [unitType, setUnitType] = React.useState<HabitUnitType>(
    initialUnitConfig.unitType
  )
  const [targetAmount, setTargetAmount] = React.useState(
    String(initialUnitConfig.targetAmount)
  )
  const [unitLabel, setUnitLabel] = React.useState(initialUnitConfig.unitLabel)

  // Quit Habit Fields
  const [contextTags, setContextTags] = React.useState(
    initialItem?.quitContext || initialDraft?.quitContext || ""
  )
  const [highRiskWindow, setHighRiskWindow] = React.useState(
    initialItem?.highRiskWindow || initialDraft?.highRiskWindow || ""
  )

  // Todo Fields
  const [dueDate, setDueDate] = React.useState(
    initialItem?.dueDate || initialDraft?.dueDate || ""
  )
  const [todoRecurring, setTodoRecurring] = React.useState<
    "ONCE" | "WEEKLY" | "MONTHLY"
  >(
    (initialItem?.todoRecurrence as "ONCE" | "WEEKLY" | "MONTHLY") ||
      initialDraft?.todoRecurrence ||
      "ONCE"
  )

  React.useEffect(() => {
    fetch("/api/categories")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load categories")
        return res.json()
      })
      .then((data) => {
        setCategories(data)
        if (data.length > 0 && mode === "create") {
          setSelectedCategoryName((prev) => prev || data[0].name)
        }
      })
      .catch((e) => console.error("Failed to load categories", e))
  }, [mode])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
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
          ? "item-title"
          : validationError.field === "targetAmount"
            ? "form-target-amount"
            : "item-tool"
      requestAnimationFrame(() => {
        document.getElementById(fieldId)?.focus()
      })
      return toast({
        title: validationError.message,
        variant: "destructive",
      })
    }
    setValidationError(null)

    setIsLoading(true)
    try {
      const finalCat = resolveCategoryName(
        customCatInput,
        selectedCategoryName,
        locale
      )
      const initialCatId = categories.find((c) => c.name === finalCat)?.id
      const categoryId = await ensureCustomCategoryId(
        customCatInput,
        initialCatId
      )

      const payload = buildQuickAddItemPayload({
        locale,
        priority,
        title,
        whyPrompt,
        type,
        layer,
        finalCategory: finalCat,
        categoryId,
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
      })

      const requestPayload =
        mode === "edit"
          ? {
              ...payload,
              whyPrompt: whyPrompt.trim() || null,
              dueDate: type === "TODO" ? dueDate || null : undefined,
              toolLinks: payload.toolLinks ?? [],
            }
          : payload

      const endpoint =
        mode === "edit" ? `/api/items/${initialItem?.id}` : "/api/items"
      const res = await fetch(endpoint, {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestPayload),
      })

      if (!res.ok) throw new Error(dict.common.notifications.saveFailed)

      toast({
        title:
          locale === "zh"
            ? mode === "edit"
              ? "事项设置已更新"
              : "新事项已创建"
            : mode === "edit"
              ? "Item updated"
              : "Item created",
        description:
          locale === "zh"
            ? `“${title.trim()}” 已成功保存。`
            : `“${title.trim()}” has been saved.`,
      })

      if (mode === "create") {
        clearPendingNewItem()
        clearQuickAddTransfer()
      }
      router.push("/dashboard")
      router.refresh()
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

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>
            {mode === "create"
              ? dict.item.newPage.title
              : dict.item.editPage.title}
          </CardTitle>
          <CardDescription>
            {mode === "create"
              ? dict.item.newPage.description
              : dict.item.editPage.description}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ItemTypeSelector value={type} onChange={setType} variant="cards" />

          <div className="space-y-1">
            <Label htmlFor="item-title" className="text-xs font-semibold">
              {titleLabel}
            </Label>
            <Input
              id="item-title"
              required
              maxLength={64}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                if (validationError?.field === "title") {
                  setValidationError(null)
                }
              }}
              placeholder={titlePlaceholder}
              aria-invalid={validationError?.field === "title" || undefined}
              aria-describedby={
                validationError?.field === "title"
                  ? "item-title-error"
                  : undefined
              }
              className="text-base sm:text-sm"
            />
            {validationError?.field === "title" && (
              <p
                id="item-title-error"
                role="alert"
                className="text-xs text-red-700 dark:text-red-400"
              >
                {validationError.message}
              </p>
            )}
          </div>

          <ItemPrioritySelector
            value={priority}
            onChange={setPriority}
            disabled={isLoading}
          />

          {type !== "TODO" && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="item-why" className="text-xs font-semibold">
                  {dict.form.fields.whyTitle}
                </Label>
                <span className="text-xs text-muted-foreground">
                  {dict.form.fields.whyTag}
                </span>
              </div>
              <Input
                id="item-why"
                value={whyPrompt}
                onChange={(e) => setWhyPrompt(e.target.value)}
                placeholder={
                  type === "HABIT"
                    ? dict.form.fields.whyHabitPlaceholder
                    : dict.form.fields.whyQuitPlaceholder
                }
                className="text-base sm:text-sm"
              />
            </div>
          )}

          {type === "HABIT" && (
            <div className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label
                    htmlFor="item-trigger"
                    className="text-xs font-semibold text-emerald-900 dark:text-emerald-200"
                  >
                    {dict.form.fields.triggerTitle}
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    {dict.form.fields.triggerTag}
                  </span>
                </div>
                <Input
                  id="item-trigger"
                  value={triggerCue}
                  onChange={(e) => setTriggerCue(e.target.value)}
                  placeholder={dict.form.fields.triggerPlaceholder}
                  className="bg-background text-base sm:text-sm"
                />
              </div>

              <HabitFrequencySelector
                value={targetFrequency}
                onChange={setTargetFrequency}
                variant="emerald"
              />

              <div className="space-y-2 border-t border-emerald-500/20 pt-2">
                <Label className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  {dict.form.fields.unitTypeTitle}
                </Label>
                <HabitUnitTypeButtons
                  value={unitType}
                  showSubtitles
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
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="space-y-1">
                      <Label
                        htmlFor="form-target-amount"
                        className="text-xs font-semibold text-foreground"
                      >
                        {dict.form.fields.targetAmount}
                      </Label>
                      <Input
                        id="form-target-amount"
                        type="number"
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
                        placeholder="例如：20"
                        aria-invalid={
                          validationError?.field === "targetAmount" || undefined
                        }
                        aria-describedby={
                          validationError?.field === "targetAmount"
                            ? "form-target-amount-error"
                            : undefined
                        }
                        className="bg-background text-base sm:text-sm"
                      />
                      {validationError?.field === "targetAmount" && (
                        <p
                          id="form-target-amount-error"
                          role="alert"
                          className="text-xs text-red-700 dark:text-red-400"
                        >
                          {validationError.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor="form-unit-label"
                        className="text-xs font-semibold text-foreground"
                      >
                        {dict.form.fields.unitLabel}
                      </Label>
                      <Input
                        id="form-unit-label"
                        value={unitLabel}
                        onChange={(e) => setUnitLabel(e.target.value)}
                        placeholder={
                          unitType === "TIME"
                            ? dict.form.fields.unitLabelTimePlaceholder
                            : dict.form.fields.unitLabelCountPlaceholder
                        }
                        className="bg-background text-base sm:text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {type === "QUIT_HABIT" && (
            <QuitHabitFields
              contextId="item-context"
              riskId="item-risk"
              contextTags={contextTags}
              highRiskWindow={highRiskWindow}
              onContextTagsChange={setContextTags}
              onHighRiskWindowChange={setHighRiskWindow}
              variant="card"
            />
          )}

          {type === "TODO" && (
            <div className="space-y-3 rounded-lg border border-blue-500/30 bg-blue-500/5 p-4">
              <div className="space-y-1.5">
                <Label
                  htmlFor="item-due"
                  className="text-xs font-semibold text-blue-900 dark:text-blue-200"
                >
                  {dict.form.fields.dueDate}
                </Label>
                <Input
                  id="item-due"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="bg-background text-base sm:text-sm"
                />
              </div>
              <TodoRecurrenceSelector
                value={todoRecurring}
                onChange={setTodoRecurring}
                variant="blue"
              />
            </div>
          )}

          <div className="space-y-2 border-t pt-2">
            <LayerSelector value={layer} onChange={setLayer} variant="grid" />
            <CategoryPickerField
              inputId="item-custom-category"
              categories={categories}
              selectedCategoryName={selectedCategoryName}
              customCatInput={customCatInput}
              onSelectCategory={(name) => {
                setSelectedCategoryName(name)
                setCustomCatInput("")
              }}
              onCustomCatChange={setCustomCatInput}
              variant="full"
            />
          </div>

          <div className="border-t pt-2">
            <RecommendedToolUrlField
              id="item-tool"
              label={dict.form.fields.toolUrlTitle}
              value={toolUrl}
              onValueChange={(value) => {
                setToolUrl(value)
                if (validationError?.field === "toolUrl") {
                  setValidationError(null)
                }
              }}
              recommendation={getDefaultDomainExample(layer)}
              recommendationLabel={dict.form.fields.toolUrlRecommendationLabel}
              enterHint={dict.form.fields.toolUrlEnterHint}
              appliedMessage={dict.form.fields.toolUrlApplied}
              errorMessage={
                validationError?.field === "toolUrl"
                  ? validationError.message
                  : null
              }
              labelClassName="text-xs font-semibold"
              inputClassName="text-xs"
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={isLoading}
          className="min-h-11"
        >
          {dict.common.actions.cancel}
        </Button>
        <Button type="submit" disabled={isLoading} className="min-h-11">
          {isLoading && <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />}
          <span>
            {mode === "edit"
              ? dict.form.fields.saveChanges
              : dict.form.fields.saveImmediate}
          </span>
        </Button>
      </div>
    </form>
  )
}
