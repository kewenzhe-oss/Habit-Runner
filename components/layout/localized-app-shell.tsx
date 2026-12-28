"use client"

import * as React from "react"

import { useI18n } from "@/lib/i18n"
import { QuickAddProvider } from "@/components/dashboard/quick-add-provider"

import Footer from "./footer"
import Navbar from "./navbar"
import { SkipToContentLink } from "./skip-to-content-link"
import { TimezoneSync } from "./timezone-sync"

interface LocalizedAppShellProps {
  children: React.ReactNode
  user: {
    id?: string
    name?: string | null
    image?: string | null
    email?: string | null
    timezone?: string | null
  }
}

export function LocalizedAppShell({ children, user }: LocalizedAppShellProps) {
  const { locale } = useI18n()

  return (
    <div
      lang={locale === "zh" ? "zh-CN" : "en"}
      className="flex min-h-screen flex-col bg-background"
    >
      <SkipToContentLink />
      {user.id && (
        <TimezoneSync
          userId={user.id}
          currentTimezone={user.timezone || "UTC"}
        />
      )}
      <QuickAddProvider isAuthenticated={Boolean(user.id)}>
        <Navbar
          isAuthenticated={Boolean(user.id)}
          user={{
            name: user.name,
            image: user.image,
            email: user.email,
          }}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="container max-w-4xl flex-1 scroll-mt-16 px-3 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-3 focus-visible:outline-none sm:px-6 sm:pt-7 md:px-8 md:pb-8"
        >
          {children}
        </main>
      </QuickAddProvider>
      <div className="hidden md:block">
        <Footer />
      </div>
    </div>
  )
}
