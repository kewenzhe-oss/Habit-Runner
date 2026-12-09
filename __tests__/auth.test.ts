/** @jest-environment node */

import { authOptions } from "@/lib/auth"
import { db } from "@/lib/db"

jest.mock("@/env.mjs", () => ({
  env: {
    ENABLE_DEMO_LOGIN: "false",
    GOOGLE_CLIENT_ID: undefined,
    GOOGLE_CLIENT_SECRET: undefined,
    GITHUB_CLIENT_ID: undefined,
    GITHUB_CLIENT_SECRET: undefined,
  },
}))

jest.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  },
}))

jest.mock("@next-auth/prisma-adapter", () => ({
  PrismaAdapter: jest.fn(() => ({})),
}))

describe("authOptions callbacks", () => {
  const baseUrl = "https://habits.dpdns.org"

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe("redirect", () => {
    const redirect = authOptions.callbacks!.redirect!

    it("allows relative paths and exact same-origin URLs", async () => {
      await expect(redirect({ url: "/dashboard", baseUrl })).resolves.toBe(
        `${baseUrl}/dashboard`
      )
      await expect(
        redirect({ url: "https://habits.dpdns.org/insights", baseUrl })
      ).resolves.toBe("https://habits.dpdns.org/insights")
    })

    it("rejects multi-tenant wildcard subdomains, protocol-relative URLs, HTTP downgrade, and external hosts", async () => {
      await expect(
        redirect({ url: "https://preview.vercel.app/dashboard", baseUrl })
      ).resolves.toBe(baseUrl)
      await expect(
        redirect({ url: "https://evil.dpdns.org/steal", baseUrl })
      ).resolves.toBe(baseUrl)
      await expect(
        redirect({ url: "http://habits.dpdns.org/dashboard", baseUrl })
      ).resolves.toBe(baseUrl)
      await expect(
        redirect({ url: "https://evildpdns.org/steal", baseUrl })
      ).resolves.toBe(baseUrl)
      await expect(
        redirect({ url: "https://evilvercel.app/steal", baseUrl })
      ).resolves.toBe(baseUrl)
      await expect(redirect({ url: "//evil.com", baseUrl })).resolves.toBe(
        baseUrl
      )
      await expect(
        redirect({ url: "https://evil.example.com/phish", baseUrl })
      ).resolves.toBe(baseUrl)
    })
  })

  describe("session", () => {
    it("maps token identity claims onto session.user", async () => {
      const sessionCb = authOptions.callbacks!.session!
      const result = await sessionCb({
        token: {
          id: "user_1",
          name: "Runner",
          email: "runner@example.com",
          picture: "https://example.com/avatar.png",
        } as any,
        session: {
          user: {},
          expires: "2026-12-31T00:00:00.000Z",
        } as any,
        user: {} as any,
        newSession: undefined,
        trigger: "update",
      })

      expect(result.user).toEqual({
        id: "user_1",
        name: "Runner",
        email: "runner@example.com",
        image: "https://example.com/avatar.png",
      })
    })
  })

  describe("jwt", () => {
    const jwtCb = authOptions.callbacks!.jwt!

    it("populates token claims on initial sign-in without querying DB", async () => {
      const result = await jwtCb({
        token: {} as any,
        user: {
          id: "user_1",
          name: "Runner",
          email: "runner@example.com",
          image: "https://example.com/avatar.png",
        } as any,
        account: null,
      })

      expect(result).toMatchObject({
        id: "user_1",
        name: "Runner",
        email: "runner@example.com",
        picture: "https://example.com/avatar.png",
      })
      expect(db.user.findUnique).not.toHaveBeenCalled()
    })

    it("returns immediately without DB lookup when token.id is already present", async () => {
      const existingToken = {
        id: "user_1",
        email: "runner@example.com",
      }
      const result = await jwtCb({
        token: existingToken as any,
        user: undefined as any,
        account: null,
      })

      expect(result).toBe(existingToken)
      expect(db.user.findUnique).not.toHaveBeenCalled()
    })

    it("recovers user id from DB for legacy tokens missing id", async () => {
      ;(db.user.findUnique as jest.Mock).mockResolvedValue({
        id: "db_user_99",
        name: "DB Runner",
        email: "legacy@example.com",
        image: null,
      })

      const result = await jwtCb({
        token: { email: "legacy@example.com" } as any,
        user: undefined as any,
        account: null,
      })

      expect(db.user.findUnique).toHaveBeenCalledWith({
        where: { email: "legacy@example.com" },
      })
      expect(result).toMatchObject({
        id: "db_user_99",
        name: "DB Runner",
        email: "legacy@example.com",
        picture: null,
      })
    })
  })
})
