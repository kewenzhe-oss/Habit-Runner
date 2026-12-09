"use client"

import * as React from "react"

export interface PublicSessionUser {
  name?: string | null
  email?: string | null
  image?: string | null
}

export interface PublicSessionState {
  isAuthenticated: boolean
  user: PublicSessionUser
}

const ANONYMOUS_SESSION: PublicSessionState = {
  isAuthenticated: false,
  user: {},
}

let cachedSessionPromise: Promise<PublicSessionState> | null = null

function fetchPublicSession(): Promise<PublicSessionState> {
  if (!cachedSessionPromise) {
    cachedSessionPromise = fetch("/api/auth/session", {
      credentials: "same-origin",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user?.id || data?.user?.email) {
          return {
            isAuthenticated: true,
            user: {
              name: data.user.name ?? null,
              email: data.user.email ?? null,
              image: data.user.image ?? null,
            },
          }
        }
        return ANONYMOUS_SESSION
      })
      .catch(() => ANONYMOUS_SESSION)
  }
  return cachedSessionPromise
}

export function usePublicSession(): PublicSessionState {
  const [sessionState, setSessionState] =
    React.useState<PublicSessionState>(ANONYMOUS_SESSION)

  React.useEffect(() => {
    let active = true
    void fetchPublicSession().then((nextState) => {
      if (active && nextState.isAuthenticated) {
        setSessionState(nextState)
      }
    })
    return () => {
      active = false
    }
  }, [])

  return sessionState
}
