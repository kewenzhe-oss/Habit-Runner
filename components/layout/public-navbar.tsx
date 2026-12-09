"use client"

import { usePublicSession } from "@/lib/public-session"
import Navbar from "@/components/layout/navbar"

export function PublicNavbar() {
  const { isAuthenticated, user } = usePublicSession()

  return (
    <Navbar
      isAuthenticated={isAuthenticated}
      variant="public"
      user={user}
      locale="zh"
    />
  )
}
