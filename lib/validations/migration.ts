import * as z from "zod"

import {
  MAX_HABIT_ACTUAL_AMOUNT,
  MAX_HABIT_COMPLETION_RATE,
} from "@/lib/config/habit"

import { calendarDateSchema } from "./common"
import { energyLevelEnum, itemCreateSchema } from "./item"

export const migrationActionEnum = z.enum([
  "create",
  "overwrite",
  "keep_both",
  "skip",
])

export const localCheckInSchema = z.object({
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
})

export const migrationOperationSchema = z.object({
  localId: z.string().trim().min(1).max(128).optional(),
  action: migrationActionEnum,
  targetCloudItemId: z.string().optional().nullable(),
  itemData: itemCreateSchema,
  checkIns: z.array(localCheckInSchema).max(1000).optional(),
  customTitleSuffix: z.string().max(32).optional(),
})

export const migrationMergeSchema = z
  .object({
    operations: z.array(migrationOperationSchema).max(100),
  })
  .superRefine((value, context) => {
    const seenLocalIds = new Set<string>()
    value.operations.forEach((operation, index) => {
      if (operation.action === "skip") return
      if (!operation.localId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["operations", index, "localId"],
          message: "A stable localId is required for merge operations",
        })
        return
      }
      if (seenLocalIds.has(operation.localId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["operations", index, "localId"],
          message: "localId values must be unique",
        })
      }
      seenLocalIds.add(operation.localId)
    })
  })

export type MigrationAction = z.infer<typeof migrationActionEnum>
export type LocalCheckInInput = z.infer<typeof localCheckInSchema>
export type MigrationOperation = z.infer<typeof migrationOperationSchema>
export type MigrationMergeInput = z.infer<typeof migrationMergeSchema>
