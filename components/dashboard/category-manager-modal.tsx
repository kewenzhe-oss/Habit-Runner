"use client"

import * as React from "react"

import { fetchWithNetworkRetry } from "@/lib/api/fetch"
import { categoryLabel } from "@/lib/category-label"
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
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/use-toast"

interface Category {
  id: string
  name: string
  icon?: string | null
  colorCode?: string | null
}

interface CategoryManagerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
  onRefresh: () => void
  getReturnFocus?: () => HTMLElement | null | undefined
}

const COLOR_PALETTE = [
  { hex: "#10B981", zh: "翡翠绿", en: "Emerald" },
  { hex: "#3B82F6", zh: "天空蓝", en: "Blue" },
  { hex: "#8B5CF6", zh: "紫罗兰", en: "Purple" },
  { hex: "#EC4899", zh: "玫瑰粉", en: "Pink" },
  { hex: "#F59E0B", zh: "琥珀黄", en: "Amber" },
  { hex: "#06B6D4", zh: "青色", en: "Cyan" },
  { hex: "#64748B", zh: "石板灰", en: "Slate" },
]

export function CategoryManagerModal({
  open,
  onOpenChange,
  categories,
  onRefresh,
  getReturnFocus,
}: CategoryManagerModalProps) {
  const { dict, format, locale } = useI18n()
  const [newCatName, setNewCatName] = React.useState("")
  const [selectedColor, setSelectedColor] = React.useState("#10B981")
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editName, setEditName] = React.useState("")
  const [deletingTarget, setDeletingTarget] = React.useState<{
    id: string
    name: string
  } | null>(null)
  const [isLoading, setIsLoading] = React.useState(false)
  const deleteTrigger = React.useRef<HTMLButtonElement | null>(null)
  const cancelDelete = React.useRef<HTMLButtonElement>(null)
  const categoryInput = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (deletingTarget) cancelDelete.current?.focus({ preventScroll: true })
  }, [deletingTarget])

  const cancelCategoryDelete = () => {
    setDeletingTarget(null)
    window.requestAnimationFrame(() => {
      deleteTrigger.current?.focus({ preventScroll: true })
    })
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoading || !newCatName.trim()) return

    setIsLoading(true)
    try {
      const res = await fetchWithNetworkRetry(
        "/api/categories",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newCatName.trim(),
            colorCode: selectedColor,
          }),
        },
        { retryCount: 0 }
      )

      if (!res.ok) throw new Error(dict.common.notifications.saveFailed)

      toast({
        title: dict.dashboard.categories.createSuccess,
        description: format(dict.dashboard.categories.createDesc, {
          name: newCatName.trim(),
        }),
      })
      setNewCatName("")
      onRefresh()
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

  const handleUpdate = async (id: string) => {
    if (isLoading || !editName.trim()) return
    setIsLoading(true)
    try {
      const res = await fetchWithNetworkRetry(
        `/api/categories/${id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: editName.trim() }),
        },
        { retryCount: 0 }
      )

      if (!res.ok) throw new Error(dict.common.notifications.updateFailed)

      toast({ title: dict.dashboard.categories.renameSuccess })
      setEditingId(null)
      onRefresh()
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

  const handleConfirmDelete = async () => {
    if (isLoading || !deletingTarget) return
    setIsLoading(true)
    try {
      const res = await fetchWithNetworkRetry(
        `/api/categories/${deletingTarget.id}`,
        { method: "DELETE" },
        { retryCount: 0 }
      )

      if (!res.ok) throw new Error(dict.common.notifications.deleteFailed)

      setDeletingTarget(null)
      toast({ title: dict.dashboard.categories.deleteSuccess })
      onRefresh()
      window.requestAnimationFrame(() => {
        categoryInput.current?.focus({ preventScroll: true })
      })
    } catch (err: any) {
      toast({
        title: dict.common.notifications.deleteFailed,
        description: err.message,
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isLoading) return
        if (!nextOpen) setDeletingTarget(null)
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        getReturnFocus={getReturnFocus}
        closeDisabled={isLoading}
        overlayClassName="data-[state=closed]:!animate-none"
        onEscapeKeyDown={(event) => {
          if (!deletingTarget) return
          event.preventDefault()
          if (!isLoading) cancelCategoryDelete()
        }}
        className="bottom-0 top-auto flex max-h-[calc(100dvh-1rem)] w-full translate-y-0 flex-col overflow-hidden rounded-b-none rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))] data-[state=closed]:!animate-none data-[state=open]:!animate-none sm:bottom-auto sm:top-1/2 sm:w-[calc(100%-1rem)] sm:max-w-[420px] sm:-translate-y-1/2 sm:rounded-2xl sm:pb-6"
      >
        {deletingTarget ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {format(dict.dashboard.categories.deleteConfirmPrompt, {
                  name: deletingTarget.name,
                })}
              </DialogTitle>
            </DialogHeader>
            <DialogFooter>
              <Button
                ref={cancelDelete}
                variant="outline"
                disabled={isLoading}
                onClick={cancelCategoryDelete}
              >
                {dict.common.actions.cancel}
              </Button>
              <Button
                variant="destructive"
                disabled={isLoading}
                onClick={handleConfirmDelete}
              >
                {isLoading
                  ? dict.common.status.saving
                  : dict.common.actions.delete}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{dict.dashboard.categories.modalTitle}</DialogTitle>
              <DialogDescription>
                {dict.dashboard.categories.modalDescription}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {/* New Category Input */}
              <form onSubmit={handleCreate} className="space-y-2">
                <div className="flex gap-2">
                  <label htmlFor="new-category-input" className="sr-only">
                    {dict.dashboard.categories.addPlaceholder}
                  </label>
                  <Input
                    ref={categoryInput}
                    id="new-category-input"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder={dict.dashboard.categories.addPlaceholder}
                    className="min-h-11 min-w-0 flex-1 text-base sm:text-sm"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    className="min-h-11 shrink-0 whitespace-nowrap px-4"
                    disabled={isLoading || !newCatName.trim()}
                  >
                    {dict.dashboard.categories.addButton}
                  </Button>
                </div>

                {/* Color circles */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">
                    {dict.dashboard.categories.colorLabel}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {COLOR_PALETTE.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        aria-label={locale === "zh" ? c.zh : c.en}
                        aria-pressed={selectedColor === c.hex}
                        onClick={() => setSelectedColor(c.hex)}
                        className="flex h-11 w-11 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        style={{
                          background: `radial-gradient(circle, ${c.hex} 0 36%, transparent 38%)`,
                          outline:
                            selectedColor === c.hex
                              ? "2px solid currentColor"
                              : "none",
                        }}
                      />
                    ))}
                  </div>
                </div>
              </form>

              {/* Existing Categories List */}
              <div className="space-y-2 border-t pt-3">
                <h3 className="text-xs font-semibold text-muted-foreground">
                  {dict.dashboard.categories.existingTitle} ({categories.length}
                  )
                </h3>
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {categories.map((cat) => {
                    const localizedName = categoryLabel(cat, locale)
                    return (
                      <div
                        key={cat.id}
                        className="flex items-center justify-between rounded-lg border bg-card p-2 text-xs"
                      >
                        {editingId === cat.id ? (
                          <div className="flex flex-1 items-center gap-1.5">
                            <label
                              htmlFor={`rename-cat-${cat.id}`}
                              className="sr-only"
                            >
                              {format(dict.dashboard.categories.renameAria, {
                                name: localizedName,
                              })}
                            </label>
                            <Input
                              id={`rename-cat-${cat.id}`}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="min-h-11 text-base sm:text-sm"
                              autoFocus
                            />
                            <Button
                              type="button"
                              size="sm"
                              className="min-h-11 px-3 text-xs"
                              onClick={() => handleUpdate(cat.id)}
                            >
                              {dict.common.actions.save}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="min-h-11 px-3 text-xs"
                              onClick={() => setEditingId(null)}
                            >
                              {dict.common.actions.cancel}
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 pl-1">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{
                                backgroundColor: cat.colorCode || "#8B5CF6",
                              }}
                            />
                            <span className="text-sm font-medium text-foreground">
                              {localizedName}
                            </span>
                          </div>
                        )}

                        {editingId !== cat.id && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={format(
                                dict.dashboard.categories.renameAria,
                                { name: localizedName }
                              )}
                              onClick={() => {
                                setEditingId(cat.id)
                                setEditName(cat.name)
                              }}
                              className="min-h-11 rounded-md px-3 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              {dict.common.actions.rename}
                            </button>
                            <button
                              type="button"
                              aria-label={format(
                                dict.dashboard.categories.deleteAria,
                                { name: localizedName }
                              )}
                              onClick={(event) => {
                                deleteTrigger.current = event.currentTarget
                                setDeletingTarget({
                                  id: cat.id,
                                  name: localizedName,
                                })
                              }}
                              className="min-h-11 rounded-md px-3 text-xs text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                            >
                              {dict.common.actions.delete}
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>

            <DialogFooter className="border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={() => {
                  if (!isLoading) onOpenChange(false)
                }}
                disabled={isLoading}
              >
                {dict.dashboard.categories.doneButton}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
