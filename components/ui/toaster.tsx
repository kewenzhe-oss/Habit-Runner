"use client"

import { useI18n } from "@/lib/i18n"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"
import { useToast } from "@/components/ui/use-toast"

export function Toaster({ closeLabel }: { closeLabel?: string }) {
  const { toasts } = useToast()
  const { dict, locale } = useI18n()
  const resolvedCloseLabel =
    closeLabel ||
    dict.common.notifications.closeNotification ||
    (locale === "zh" ? "关闭通知" : "Close notification")

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose aria-label={resolvedCloseLabel} />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
