import { PrismaAdapter } from "@next-auth/prisma-adapter"
import { NextAuthOptions } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import GithubProvider from "next-auth/providers/github"
import GoogleProvider from "next-auth/providers/google"

import { env } from "@/env.mjs"
import { db } from "@/lib/db"

const providers: any[] = []
const demoLoginEnabled =
  process.env.NODE_ENV !== "production" && env.ENABLE_DEMO_LOGIN !== "false"
const demoUserEmail = (process.env.DEMO_LOGIN_EMAIL || "demo@habitrunner.dev")
  .trim()
  .toLowerCase()
const demoUserName = process.env.DEMO_LOGIN_NAME?.trim() || "Demo Runner"

if (demoLoginEnabled) {
  providers.push(
    CredentialsProvider({
      id: "credentials",
      name: "Local Test Account",
      credentials: {
        email: {
          label: "Email",
          type: "email",
          placeholder: "demo@habitrunner.dev",
        },
        name: { label: "Name", type: "text", placeholder: "Demo User" },
      },
      async authorize(credentials) {
        const requestedEmail =
          credentials?.email?.trim().toLowerCase() || demoUserEmail
        if (requestedEmail !== demoUserEmail) {
          return null
        }
        const name = credentials?.name?.trim() || demoUserName

        try {
          let user = await db.user.findUnique({
            where: { email: demoUserEmail },
          })

          if (!user) {
            user = await db.user.create({
              data: {
                email: demoUserEmail,
                name,
                timezone: "Asia/Shanghai",
              },
            })
          }

          return {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          }
        } catch (error) {
          console.error("Credentials login error", error)
          return null
        }
      },
    })
  )
}

if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    })
  )
}

if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
  providers.push(
    GithubProvider({
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
    })
  )
}

const partialOAuthProviders = [
  Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)
    ? "Google"
    : null,
  Boolean(env.GITHUB_CLIENT_ID) !== Boolean(env.GITHUB_CLIENT_SECRET)
    ? "GitHub"
    : null,
].filter(Boolean)

if (partialOAuthProviders.length > 0) {
  throw new Error(
    `Incomplete OAuth configuration for ${partialOAuthProviders.join(", ")}`
  )
}

const isProductionBuild = process.env.NEXT_PHASE === "phase-production-build"

if (
  process.env.NODE_ENV === "production" &&
  !isProductionBuild &&
  providers.length === 0
) {
  throw new Error(
    "At least one production authentication provider must be configured"
  )
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(db),
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/signin",
  },
  providers,
  callbacks: {
    async redirect({ url, baseUrl }) {
      // Allows relative callback URLs (excluding protocol-relative //evil.com)
      if (url.startsWith("/") && !url.startsWith("//"))
        return `${baseUrl}${url}`
      try {
        const parsedUrl = new URL(url)
        const parsedBase = new URL(baseUrl)
        if (parsedUrl.origin === parsedBase.origin) {
          return url
        }
        const allowedOrigins = (process.env.NEXTAUTH_ALLOWED_ORIGINS || "")
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean)
        if (
          parsedUrl.protocol === "https:" &&
          allowedOrigins.includes(parsedUrl.origin)
        ) {
          return url
        }
      } catch {
        // ignore
      }
      return baseUrl
    },
    async session({ token, session }) {
      if (token) {
        session.user.id = token.id
        session.user.name = token.name
        session.user.email = token.email
        session.user.image = token.picture
      }

      return session
    },
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id
        token.name = user.name
        token.email = user.email
        token.picture = user.image
        return token
      }

      if (trigger === "update" && session) {
        const nextName =
          typeof (session as any).name === "string"
            ? (session as any).name
            : undefined
        const nextImage =
          typeof (session as any).image === "string"
            ? (session as any).image
            : undefined
        return {
          ...token,
          ...(nextName !== undefined ? { name: nextName } : {}),
          ...(nextImage !== undefined ? { picture: nextImage } : {}),
        }
      }

      // Signed tokens already carry the identity. Only recover older tokens
      // that predate the id claim; profile reads belong to the page request.
      if (token.id || !token.email) return token

      const dbUser = await db.user.findUnique({ where: { email: token.email } })

      if (!dbUser) {
        return token
      }

      return {
        ...token,
        id: dbUser.id,
        name: dbUser.name,
        email: dbUser.email,
        picture: dbUser.image,
      }
    },
  },
}
