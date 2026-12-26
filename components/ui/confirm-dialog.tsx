"use client"

import * as React from "react"

import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Icons } from "@/components/icons"

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: "default" | "destructive"
  isLoading?: boolean
  onConfirm: () => void | Promise<void>
  getReturnFocus?: () => HTMLElement | null | undefined
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  variant = "default",
  isLoading = false,
  onConfirm,
  getReturnFocus,
}: ConfirmDialogProps) {
  const { dict, locale } = useI18n()

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isLoading) return
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        getReturnFocus={getReturnFocus}
        closeDisabled={isLoading}
        className="bottom-0 top-auto w-full translate-y-0 rounded-b-none rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-auto sm:top-1/2 sm:w-[calc(100%-1rem)] sm:max-w-[400px] sm:-translate-y-1/2 sm:rounded-2xl sm:pb-6"
      >
        <DialogHeader className="text-left">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          {description && (
            <DialogDescription className="pt-1 text-sm leading-relaxed">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        <DialogFooter className="mt-2 gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
            className="min-h-11"
          >
            {cancelLabel || dict.common.actions.cancel}
          </Button>
          <Button
            type="button"
            variant={variant === "destructive" ? "destructive" : "default"}
            onClick={onConfirm}
            disabled={isLoading}
            className="min-h-11 gap-2"
          >
            {isLoading && (
              <Icons.spinner
                aria-hidden="true"
                className="h-4 w-4 animate-spin"
              />
            )}
            {confirmLabel ||
              (variant === "destructive"
                ? dict.common.actions.delete
                : locale === "zh"
                  ? "确认"
                  : "Confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
