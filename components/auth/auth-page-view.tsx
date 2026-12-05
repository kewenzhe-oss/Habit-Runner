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
import { Icons } from "@/components/icons"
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
    <main className="container flex h-screen w-screen flex-col items-center justify-center">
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
          googleEnabled={Boolean(
            env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
          )}
          githubEnabled={Boolean(
            env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
          )}
        />
        <p className="px-8 text-center text-sm text-muted-foreground">
          {promptText}{" "}
          <Link
            href={switchHref}
            className="hover:text-brand underline underline-offset-4"
          >
            {switchLabel}
          </Link>
        </p>
      </div>
    </main>
  )
}
