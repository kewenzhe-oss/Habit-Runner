import * as z from "zod"

import { MAX_BACKUP_FILE_BYTES } from "@/lib/config/backup"
import {
  MAX_HABIT_ACTUAL_AMOUNT,
  MAX_HABIT_COMPLETION_RATE,
} from "@/lib/config/habit"

import { calendarDateSchema, hexColorSchema } from "./common"
import { energyLevelEnum, itemCreateSchema, itemTypeEnum } from "./item"

export const BACKUP_LIMITS = {
  bytes: MAX_BACKUP_FILE_BYTES,
  categories: 2_000,
  items: 5_000,
  checkIns: 250_000,
  dailyEnergyStates: 20_000,
} as const

const backupCategorySchema = z.object({
  name: z.string().trim().min(1).max(32),
  colorCode: hexColorSchema.optional().nullable(),
  icon: z.string().max(32).optional().nullable(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
})

const backupItemSchema = itemCreateSchema.extend({
  itemRef: z.string().trim().min(1).max(128).optional(),
  sourceId: z.string().trim().min(1).max(128).optional().nullable(),
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"]).optional(),
  sortOrder: z.number().int().min(0).max(100_000).optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
  archivedAt: z.string().datetime().optional().nullable(),
})

const backupCheckInSchema = z.object({
  itemRef: z.string().trim().min(1).max(128).optional(),
  itemTitle: z.string().min(1).max(64).optional(),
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
    .max(MAX_HABIT_ACTUAL_AMOUNT)
    .optional()
    .nullable(),
  completionRate: z
    .number()
    .int()
    .min(0)
    .max(MAX_HABIT_COMPLETION_RATE)
    .optional()
    .nullable(),
  restReasonTag: z.string().max(128).optional().nullable(),
  notes: z.string().max(1024).optional().nullable(),
  nextIntent: z.string().max(200).optional().nullable(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
})

const backupDailyEnergySchema = z.object({
  date: calendarDateSchema,
  energyLevel: energyLevelEnum,
  note: z.string().max(200).optional().nullable(),
})

export const backupImportSchema = z
  .object({
    version: z.enum(["1.0", "1.1"]).optional(),
    exportedAt: z.string().max(64).optional(),
    userEmail: z.string().max(320).optional().nullable(),
    categories: z
      .array(backupCategorySchema)
      .max(BACKUP_LIMITS.categories)
      .optional()
      .default([]),
    items: z.array(backupItemSchema).max(BACKUP_LIMITS.items),
    checkIns: z
      .array(backupCheckInSchema)
      .max(BACKUP_LIMITS.checkIns)
      .optional()
      .default([]),
    dailyEnergyStates: z
      .array(backupDailyEnergySchema)
      .max(BACKUP_LIMITS.dailyEnergyStates)
      .optional()
      .default([]),
  })
  .superRefine((backup, context) => {
    const itemRefs = new Set<string>()
    const sourceIds = new Set<string>()
    backup.items.forEach((item, index) => {
      if (item.itemRef) {
        if (itemRefs.has(item.itemRef)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["items", index, "itemRef"],
            message: "itemRef values must be unique",
          })
        }
        itemRefs.add(item.itemRef)
      }

      if (item.sourceId) {
        if (sourceIds.has(item.sourceId)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["items", index, "sourceId"],
            message: "sourceId values must be unique",
          })
        }
        sourceIds.add(item.sourceId)
      }
    })

    backup.checkIns.forEach((checkIn, index) => {
      if (!checkIn.itemRef && !checkIn.itemTitle) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checkIns", index],
          message: "Each check-in needs an itemRef or itemTitle",
        })
      }
      if (
        checkIn.itemRef &&
        backup.version === "1.1" &&
        !itemRefs.has(checkIn.itemRef)
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checkIns", index, "itemRef"],
          message: "Check-in itemRef does not exist in the backup",
        })
      }
    })
  })

export type BackupImportInput = z.infer<typeof backupImportSchema>
