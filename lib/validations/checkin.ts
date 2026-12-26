import * as z from "zod"

import { MAX_HABIT_ACTUAL_AMOUNT } from "@/lib/config/habit"

import { calendarDateSchema } from "./common"

export const MAX_CHECK_IN_VERSION = 2_147_483_647

export const dailyEnergySchema = z.object({
  date: calendarDateSchema,
  energyLevel: z.enum(["HIGH", "NORMAL", "LOW", "REST"]),
  note: z.string().max(200).optional(),
})

export const checkInMutationIdSchema = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/)

export const checkInIdSchema = z.string().min(1).max(128)

export const checkInCreateSchema = z.object({
  date: calendarDateSchema.optional(),
  expectedCheckInId: checkInIdSchema.optional().nullable(),
  expectedVersion: z
    .number()
    .int()
    .min(0)
    .max(MAX_CHECK_IN_VERSION)
    .optional()
    .nullable(),
  expectedUpdatedAt: z.string().datetime().optional().nullable(),
  actualAmount: z
    .number()
    .finite()
    .min(0)
    .max(MAX_HABIT_ACTUAL_AMOUNT)
    .optional()
    .nullable(),
  restReasonTag: z.string().max(128).optional().nullable(),
  notes: z.string().max(500).optional(),
  nextIntent: z.string().max(200).optional(),
  locale: z.enum(["zh", "en"]).optional(),
})

export const quitStatusSchema = z.object({
  date: calendarDateSchema.optional(),
  expectedCheckInId: checkInIdSchema.optional().nullable(),
  expectedVersion: z
    .number()
    .int()
    .min(0)
    .max(MAX_CHECK_IN_VERSION)
    .optional()
    .nullable(),
  expectedUpdatedAt: z.string().datetime().optional().nullable(),
  status: z.enum(["KEPT", "LAPSED"]),
  notes: z.string().max(500).optional(),
  locale: z.enum(["zh", "en"]).optional(),
})

export const todoStatusSchema = z.object({
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]),
  date: calendarDateSchema.optional(),
  expectedItemStatus: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]).optional(),
  expectedItemUpdatedAt: z.string().datetime().optional(),
  expectedCheckInId: checkInIdSchema.optional().nullable(),
  expectedCheckInVersion: z
    .number()
    .int()
    .min(0)
    .max(MAX_CHECK_IN_VERSION)
    .optional()
    .nullable(),
  expectedCheckInUpdatedAt: z.string().datetime().optional().nullable(),
  expectedCheckInDate: calendarDateSchema.optional().nullable(),
  actualEnergy: z.enum(["HIGH", "NORMAL", "LOW"]).optional(),
  notes: z.string().max(500).optional(),
  locale: z.enum(["zh", "en"]).optional(),
})
