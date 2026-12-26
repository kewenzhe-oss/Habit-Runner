import { createEnv } from "@t3-oss/env-nextjs"
import { z } from "zod"

const postgresUrl = z
  .string()
  .url()
  .refine(
    (value) =>
      value.startsWith("postgresql://") || value.startsWith("postgres://"),
    "DATABASE_URL must use the PostgreSQL protocol"
  )

const httpUrl = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith("http://") || value.startsWith("https://"),
    "URL must use the HTTP or HTTPS protocol"
  )

export const env = createEnv({
  server: {
    NEXTAUTH_URL: httpUrl.optional(),
    NEXTAUTH_SECRET: z.string().min(32),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    GITHUB_CLIENT_ID: z.string().min(1).optional(),
    GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
    DATABASE_URL: postgresUrl,
    ENABLE_DEMO_LOGIN: z.enum(["true", "false"]).optional(),
    DEMO_LOGIN_EMAIL: z.string().email().optional(),
    DEMO_LOGIN_NAME: z.string().min(1).max(80).optional(),
  },
  client: {
    NEXT_PUBLIC_APP_URL: httpUrl.optional(),
  },
  runtimeEnv: {
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
    ENABLE_DEMO_LOGIN: process.env.ENABLE_DEMO_LOGIN,
    DEMO_LOGIN_EMAIL: process.env.DEMO_LOGIN_EMAIL,
    DEMO_LOGIN_NAME: process.env.DEMO_LOGIN_NAME,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
})
