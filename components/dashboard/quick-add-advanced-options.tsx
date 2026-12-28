"use client"

import * as React from "react"
import { ItemPriority, Layer } from "@/types"

import { getDefaultDomainExample } from "@/lib/defaultDomainExamples"
import type {
  QuickAddItemType,
  QuickAddUnitType,
} from "@/lib/domain/quick-add-item"
import { useI18n } from "@/lib/i18n"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Icons } from "@/components/icons"
import {
  CategoryPickerField,
  FormCategoryOption,
  LayerSelector,
  QuitHabitFields,
  TodoRecurrenceSelector,
} from "@/components/items/item-form-sections"
import { ItemPrioritySelector } from "@/components/items/item-priority-selector"
import { RecommendedToolUrlField } from "@/components/items/recommended-tool-url-field"

interface QuickAddAdvancedOptionsProps {
  type: QuickAddItemType
  priority: ItemPriority
  onPriorityChange: (priority: ItemPriority) => void
  selectedLayer: Layer
  onLayerChange: (layer: Layer) => void
  whyPrompt: string
  onWhyPromptChange: (value: string) => void
  triggerCue: string
  onTriggerCueChange: (value: string) => void
  unitType: QuickAddUnitType
  unitLabel: string
  onUnitLabelChange: (value: string) => void
  contextTags: string
  onContextTagsChange: (value: string) => void
  highRiskWindow: string
  onHighRiskWindowChange: (value: string) => void
  todoRecurring: "ONCE" | "WEEKLY" | "MONTHLY"
  onTodoRecurringChange: (value: "ONCE" | "WEEKLY" | "MONTHLY") => void
  categories: FormCategoryOption[]
  selectedCategoryName: string
  customCatInput: string
  onSelectCategory: (name: string) => void
  onCustomCatChange: (value: string) => void
  toolUrl: string
  onToolUrlChange: (value: string) => void
  toolUrlError?: string | null
  open?: boolean
  onOpenChange?: (open: boolean) => void
  disabled?: boolean
  footer?: React.ReactNode
}

export function QuickAddAdvancedOptions({
  type,
  priority,
  onPriorityChange,
  selectedLayer,
  onLayerChange,
  whyPrompt,
  onWhyPromptChange,
  triggerCue,
  onTriggerCueChange,
  unitType,
  unitLabel,
  onUnitLabelChange,
  contextTags,
  onContextTagsChange,
  highRiskWindow,
  onHighRiskWindowChange,
  todoRecurring,
  onTodoRecurringChange,
  categories,
  selectedCategoryName,
  customCatInput,
  onSelectCategory,
  onCustomCatChange,
  toolUrl,
  onToolUrlChange,
  toolUrlError,
  open,
  onOpenChange,
  disabled = false,
  footer,
}: QuickAddAdvancedOptionsProps) {
  const { dict } = useI18n()

  return (
    <details
      open={open}
      onToggle={(event) => onOpenChange?.(event.currentTarget.open)}
      className="group rounded-lg border border-border/70 bg-muted/15 text-sm transition-all"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 py-2 font-medium text-muted-foreground transition-colors hover:text-foreground">
        <div className="flex items-center gap-1.5">
          <Icons.settings className="h-3.5 w-3.5 text-muted-foreground" />
          <span>{dict.form.fields.moreOptionsTitle}</span>
        </div>
        <Icons.next className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-90" />
      </summary>

      <div className="space-y-3 border-t border-border/50 p-3 pt-2.5">
        <ItemPrioritySelector
          value={priority}
          onChange={onPriorityChange}
          disabled={disabled}
        />

        <LayerSelector
          value={selectedLayer}
          onChange={onLayerChange}
          variant="pills"
        />

        <div className="space-y-1">
          <Label
            htmlFor="advanced-why"
            className="text-xs font-medium text-foreground"
          >
            {dict.form.fields.whyTitle}
          </Label>
          <Input
            id="advanced-why"
            value={whyPrompt}
            onChange={(e) => onWhyPromptChange(e.target.value)}
            placeholder={
              type === "HABIT"
                ? dict.form.fields.whyHabitPlaceholder
                : dict.form.fields.whyQuitPlaceholder
            }
            className="h-11 text-base sm:text-sm"
          />
        </div>

        {type === "HABIT" && (
          <>
            <div className="space-y-1">
              <Label
                htmlFor="advanced-trigger"
                className="text-xs font-medium text-foreground"
              >
                {dict.form.fields.triggerTitle}
              </Label>
              <Input
                id="advanced-trigger"
                value={triggerCue}
                onChange={(e) => onTriggerCueChange(e.target.value)}
                placeholder={dict.form.fields.triggerPlaceholder}
                className="h-11 text-base sm:text-sm"
              />
            </div>

            {unitType !== "BINARY" && (
              <div className="space-y-1">
                <Label
                  htmlFor="advanced-unit-label"
                  className="text-xs font-medium text-foreground"
                >
                  {dict.form.fields.unitLabel}
                </Label>
                <Input
                  id="advanced-unit-label"
                  value={unitLabel}
                  onChange={(e) => onUnitLabelChange(e.target.value)}
                  placeholder={
                    unitType === "TIME"
                      ? dict.form.fields.unitLabelTimePlaceholder
                      : dict.form.fields.unitLabelCountPlaceholder
                  }
                  className="h-11 text-base sm:text-sm"
                />
              </div>
            )}
          </>
        )}

        {type === "QUIT_HABIT" && (
          <QuitHabitFields
            contextId="advanced-context-tags"
            riskId="advanced-risk-window"
            contextTags={contextTags}
            highRiskWindow={highRiskWindow}
            onContextTagsChange={onContextTagsChange}
            onHighRiskWindowChange={onHighRiskWindowChange}
            variant="compact"
          />
        )}

        {type === "TODO" && (
          <TodoRecurrenceSelector
            value={todoRecurring}
            onChange={onTodoRecurringChange}
            variant="primary"
          />
        )}

        <CategoryPickerField
          inputId="quick-custom-category"
          categories={categories}
          selectedCategoryName={selectedCategoryName}
          customCatInput={customCatInput}
          onSelectCategory={onSelectCategory}
          onCustomCatChange={onCustomCatChange}
          variant="compact"
        />

        <RecommendedToolUrlField
          id="advanced-tool-url"
          label={dict.form.fields.toolUrlTitle}
          value={toolUrl}
          onValueChange={onToolUrlChange}
          recommendation={getDefaultDomainExample(selectedLayer)}
          recommendationLabel={dict.form.fields.toolUrlRecommendationLabel}
          enterHint={dict.form.fields.toolUrlEnterHint}
          appliedMessage={dict.form.fields.toolUrlApplied}
          errorMessage={toolUrlError}
          labelClassName="text-xs font-medium text-foreground"
          inputClassName="h-11 text-base sm:text-sm"
        />

        {footer && (
          <div className="border-t border-border/60 pt-3">{footer}</div>
        )}
      </div>
    </details>
  )
}
