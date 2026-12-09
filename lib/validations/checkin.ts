import * as z from "zod"

import { calendarDateSchema } from "./common"

export const dailyEnergySchema = z.object({
  date: calendarDateSchema,
  energyLevel: z.enum(["HIGH", "NORMAL", "LOW", "REST"]),
  note: z.string().max(200).optional(),
})

export const checkInCreateSchema = z.object({
  date: calendarDateSchema.optional(),
  actualAmount: z.number().finite().min(0).max(1_000_000).optional().nullable(),
  restReasonTag: z.string().max(128).optional().nullable(),
  notes: z.string().max(500).optional(),
  nextIntent: z.string().max(200).optional(),
})

export const quitStatusSchema = z.object({
  date: calendarDateSchema.optional(),
  status: z.enum(["KEPT", "LAPSED"]),
  notes: z.string().max(500).optional(),
})

export const todoStatusSchema = z.object({
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]),
  date: calendarDateSchema.optional(),
  actualEnergy: z.enum(["HIGH", "NORMAL", "LOW"]).optional(),
  notes: z.string().max(500).optional(),
})
