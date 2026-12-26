"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { User } from "@prisma/client"

import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { userNameSchema } from "@/lib/validations/user"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/use-toast"
import { Icons } from "@/components/icons"

interface UserNameFormProps extends React.HTMLAttributes<HTMLFormElement> {
  user: Pick<User, "id" | "name">
}

export function UserNameForm({ user, className, ...props }: UserNameFormProps) {
  const router = useRouter()
  const { dict } = useI18n()
  const [name, setName] = React.useState(user?.name || "")
  const [nameError, setNameError] = React.useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const nameInputRef = React.useRef<HTMLInputElement>(null)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = userNameSchema.safeParse({ name })
    if (!parsed.success) {
      setNameError(
        parsed.error.issues[0]?.message ||
          dict.common.notifications.updateFailed
      )
      requestAnimationFrame(() => nameInputRef.current?.focus())
      return
    }

    setNameError(null)
    setIsSubmitting(true)
    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: parsed.data.name,
        }),
      })

      if (!response.ok) {
        toast({
          title: dict.common.notifications.updateFailed,
          description: dict.common.notifications.networkError,
          variant: "destructive",
        })
        return
      }

      toast({
        description: dict.item.settingsPage.updateNameSuccess,
      })

      router.refresh()
    } catch {
      toast({
        title: dict.common.notifications.updateFailed,
        description: dict.common.notifications.networkError,
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form className={cn(className)} onSubmit={onSubmit} {...props}>
      <Card>
        <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
          <h2 className="text-base font-semibold">
            {dict.item.settingsPage.displayNameTitle}
          </h2>
          <CardDescription className="text-sm">
            {dict.item.settingsPage.displayNameDesc}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 p-4 pt-0 sm:p-5 sm:pt-0">
          <div className="grid min-w-0 gap-1">
            <Label className="sr-only" htmlFor="name">
              {dict.item.settingsPage.displayNameTitle}
            </Label>
            <Input
              ref={nameInputRef}
              id="name"
              name="name"
              className="w-full"
              placeholder={dict.item.settingsPage.displayNamePlaceholder}
              value={name}
              aria-invalid={Boolean(nameError) || undefined}
              aria-describedby={nameError ? "name-error" : undefined}
              onChange={(e) => {
                setName(e.target.value)
                if (nameError) setNameError(null)
              }}
            />
            {nameError && (
              <p
                id="name-error"
                role="alert"
                className="px-1 text-xs text-red-700 dark:text-red-400"
              >
                {nameError}
              </p>
            )}
          </div>

          <button
            type="submit"
            className={cn(buttonVariants({ size: "sm" }), "min-h-11 px-4")}
            disabled={isSubmitting}
          >
            {isSubmitting && (
              <Icons.spinner className="mr-2 h-4 w-4 animate-spin" />
            )}
            <span>{dict.item.settingsPage.saveChangesButton}</span>
          </button>
        </CardContent>
      </Card>
    </form>
  )
}
