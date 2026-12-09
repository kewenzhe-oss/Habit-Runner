"use client"

import { usePublicSession } from "@/lib/public-session"
import Hero from "@/components/pages/hero"

export function PublicHero() {
  const { isAuthenticated } = usePublicSession()

  return <Hero isAuthenticated={isAuthenticated} />
}
