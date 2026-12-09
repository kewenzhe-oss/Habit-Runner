import { PrismaClient } from "@prisma/client"

declare global {
  var cachedPrisma: PrismaClient | undefined
}

const prisma = globalThis.cachedPrisma ?? new PrismaClient()

if (!globalThis.cachedPrisma) {
  globalThis.cachedPrisma = prisma
}

export const db = prisma
