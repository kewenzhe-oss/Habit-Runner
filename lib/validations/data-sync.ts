import * as z from "zod"

import { calendarDateSchema, hexColorSchema } from "./common"
import {
  energyLevelEnum,
  itemCreateSchema,
  itemTypeEnum,
} from "./item"

const backupCategorySchema = z.object({
  name: z.string().trim().min(1).max(32),
  colorCode: hexColorSchema.optional().nullable(),
  icon: z.string().max(32).optional().nullable(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
})

const backupItemSchema = itemCreateSchema.extend({
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"]).optional(),
  sortOrder: z.number().int().min(0).max(100_000).optional(),
})

const backupCheckInSchema = z.object({
  itemTitle: z.string().min(1).max(64),
  itemType: itemTypeEnum.optional(),
  date: calendarDateSchema,
  status: z.enum(["COMPLETED", "KEPT", "LAPSED", "REST", "SKIPPED"]),
  plannedEnergy: energyLevelEnum.optional().nullable(),
  actualEnergy: energyLevelEnum.optional().nullable(),
  actionText: z.string().max(256).optional().nullable(),
  actualAmount: z
    .number()
    .finite()
    .min(0)
    .max(1_000_000)
    .optional()
    .nullable(),
  completionRate: z.number().int().min(0).max(10_000).optional().nullable(),
  restReasonTag: z.string().max(128).optional().nullable(),
  notes: z.string().max(1024).optional().nullable(),
  nextIntent: z.string().max(200).optional().nullable(),
})

const backupDailyEnergySchema = z.object({
  date: calendarDateSchema,
  energyLevel: energyLevelEnum,
  note: z.string().max(200).optional().nullable(),
})

export const backupImportSchema = z.object({
  version: z.string().max(16).optional(),
  exportedAt: z.string().max(64).optional(),
  userEmail: z.string().max(320).optional().nullable(),
  categories: z.array(backupCategorySchema).max(200).optional().default([]),
  items: z.array(backupItemSchema).max(500),
  checkIns: z.array(backupCheckInSchema).max(50_000).optional().default([]),
  dailyEnergyStates: z
    .array(backupDailyEnergySchema)
    .max(5_000)
    .optional()
    .default([]),
})

export type BackupImportInput = z.infer<typeof backupImportSchema>
