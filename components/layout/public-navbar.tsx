"use client"

import type { Locale } from "@/lib/i18n"
import { usePublicSession } from "@/lib/public-session"
import Navbar from "@/components/layout/navbar"

export function PublicNavbar({ locale = "en" }: { locale?: Locale }) {
  const { isAuthenticated, user } = usePublicSession()

  return (
    <Navbar
      isAuthenticated={isAuthenticated}
      variant="public"
      user={user}
      locale={locale}
    />
  )
}
