"use client"

import * as React from "react"

import { fetchWithNetworkRetry } from "@/lib/api/fetch"
import { MAX_BACKUP_FILE_BYTES } from "@/lib/config/backup"
import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

export function DataBackupCard() {
  const { dict, format, locale } = useI18n()
  const copy = dict.item.settingsPage.backup
  const [isExporting, setIsExporting] = React.useState(false)
  const [isImporting, setIsImporting] = React.useState(false)
  const [pendingImport, setPendingImport] = React.useState<{
    data: unknown
    itemCount: number
    checkInCount: number
  } | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const handleExport = async () => {
    if (isExporting || isImporting) return
    setIsExporting(true)
    try {
      const res = await fetchWithNetworkRetry("/api/data/export", undefined, {
        retryCount: 0,
        timeoutMs: 30_000,
      })
      if (!res.ok) throw new Error("导出失败")
      const data = await res.json()

      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `habit-runner-backup-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)

      toast({
        title: copy.exportSuccess,
      })
    } catch {
      toast({
        variant: "destructive",
        title: copy.exportError,
      })
    } finally {
      setIsExporting(false)
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        throw new Error("Backup file is too large")
      }
      const text = await file.text()
      const json = JSON.parse(text)
      if (!json || typeof json !== "object") {
        throw new Error("Invalid backup file")
      }
      const itemCount = Array.isArray((json as any).items)
        ? (json as any).items.length
        : 0
      const checkInCount = Array.isArray((json as any).checkIns)
        ? (json as any).checkIns.length
        : 0
      setPendingImport({ data: json, itemCount, checkInCount })
    } catch {
      toast({
        variant: "destructive",
        title: copy.importError,
      })
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }

  const handleConfirmImport = async () => {
    if (!pendingImport || isImporting || isExporting) return
    setIsImporting(true)
    try {
      const res = await fetchWithNetworkRetry(
        "/api/data/import",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(pendingImport.data),
        },
        { retryCount: 0, timeoutMs: 75_000 }
      )

      if (!res.ok) throw new Error("导入失败")
      const result = await res.json()

      setPendingImport(null)
      toast({
        title: copy.importSuccess,
        description: format(copy.importSummary, {
          items: result.itemsImported,
          checkIns: result.checkInsImported,
        }),
      })

      setTimeout(() => {
        window.location.reload()
      }, 1200)
    } catch {
      toast({
        variant: "destructive",
        title: copy.importError,
      })
    } finally {
      setIsImporting(false)
    }
  }

  return (
    <Card>
      <details className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-lg p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5 [&::-webkit-details-marker]:hidden">
          <Icons.download
            aria-hidden="true"
            className="h-5 w-5 shrink-0 text-muted-foreground"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-base font-semibold">{copy.title}</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {copy.description}
            </p>
          </div>
          <Icons.down
            aria-hidden="true"
            className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="grid gap-3 border-t p-4 sm:grid-cols-2 sm:p-5">
          <Button
            variant="outline"
            onClick={handleExport}
            disabled={isExporting || isImporting}
            className="min-h-11 gap-2"
          >
            {isExporting ? (
              <Icons.spinner className="h-4 w-4 animate-spin" />
            ) : (
              <Icons.download className="h-4 w-4" />
            )}
            {copy.export}
          </Button>
          <Button
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={isExporting || isImporting}
            className="min-h-11 gap-2"
          >
            {isImporting ? (
              <Icons.spinner className="h-4 w-4 animate-spin" />
            ) : (
              <Icons.upload className="h-4 w-4" />
            )}
            {copy.import}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label={copy.import}
          />
        </div>
      </details>

      <ConfirmDialog
        open={Boolean(pendingImport)}
        onOpenChange={(next) => {
          if (!next) setPendingImport(null)
        }}
        title={locale === "zh" ? "确认导入备份数据" : "Confirm backup import"}
        description={
          pendingImport
            ? locale === "zh"
              ? `检测到 ${pendingImport.itemCount} 个事项与 ${pendingImport.checkInCount} 条记录。导入将与当前账号数据合并，是否继续？`
              : `Found ${pendingImport.itemCount} items and ${pendingImport.checkInCount} check-ins. Continue importing into your account?`
            : undefined
        }
        confirmLabel={copy.import}
        isLoading={isImporting}
        onConfirm={handleConfirmImport}
      />
    </Card>
  )
}
