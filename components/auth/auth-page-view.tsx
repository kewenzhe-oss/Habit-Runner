import Link from "next/link"
import { redirect } from "next/navigation"

import { env } from "@/env.mjs"
import {
  buildSignInUrl,
  buildSignUpUrl,
  resolvePostSignInPath,
} from "@/lib/auth-redirect"
import { getDictionary } from "@/lib/i18n"
import { getCurrentUser } from "@/lib/session"
import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"
import { Toaster } from "@/components/ui/toaster"
import { Icons } from "@/components/icons"
import { SkipToContentLink } from "@/components/layout/skip-to-content-link"
import { UserAuthForm } from "@/components/user/user-auth-form"

export type AuthPageSearchParams = Promise<{
  redirect?: string
  restore?: string
}>

interface AuthPageViewProps {
  mode: "signIn" | "signUp"
  searchParams?: AuthPageSearchParams
}

export async function AuthPageView({ mode, searchParams }: AuthPageViewProps) {
  const dict = getDictionary("en")
  const params = searchParams ? await searchParams : {}
  const callbackUrl = resolvePostSignInPath(params)
  const user = await getCurrentUser()
  if (user) redirect(callbackUrl)

  const isSignIn = mode === "signIn"
  const copy = isSignIn ? dict.auth.signIn : dict.auth.signUp
  const promptText = isSignIn
    ? dict.auth.signIn.noAccountPrompt
    : dict.auth.signUp.alreadyHaveAccountPrompt
  const switchLabel = isSignIn
    ? dict.auth.signIn.createAccountLink
    : dict.auth.signUp.signInLink
  const switchHref = isSignIn
    ? buildSignUpUrl(callbackUrl)
    : buildSignInUrl(callbackUrl)

  return (
    <>
      <SkipToContentLink locale="en" />
      <main
        id="main-content"
        lang="en"
        tabIndex={-1}
        className="container flex min-h-[100dvh] w-full scroll-mt-16 flex-col items-center justify-center focus-visible:outline-none"
      >
        <Link
          href="/"
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "absolute left-4 top-4 md:left-8 md:top-8"
          )}
        >
          <>
            <Icons.back className="mr-2 h-4 w-4" />
            {copy.backHome}
          </>
        </Link>
        <div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]">
          <div className="flex flex-col space-y-2 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">
              {copy.title}
            </h1>
            <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
          </div>
          <UserAuthForm
            callbackUrl={callbackUrl}
            demoEnabled={
              process.env.NODE_ENV !== "production" &&
              env.ENABLE_DEMO_LOGIN !== "false"
            }
            demoEmail={env.DEMO_LOGIN_EMAIL || "demo@habitrunner.dev"}
            demoName={env.DEMO_LOGIN_NAME || "Demo Runner"}
            googleEnabled={Boolean(
              env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
            )}
            githubEnabled={Boolean(
              env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
            )}
          />
          <div className="flex flex-wrap items-center justify-center gap-x-1 px-8 text-center text-sm text-muted-foreground">
            <span>{promptText}</span>
            <Link
              href={switchHref}
              className="hover:text-brand inline-flex min-h-11 items-center whitespace-nowrap underline underline-offset-4"
            >
              {switchLabel}
            </Link>
          </div>
        </div>
      </main>
      <Toaster closeLabel={dict.common.notifications.closeNotification} />
    </>
  )
}
