import * as z from "zod"

import { ianaTimeZoneSchema } from "./common"

export const userNameSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(32),
  timezone: ianaTimeZoneSchema.optional(),
})

export const userProfileUpdateSchema = z
  .object({
    name: z
      .string()
      .min(2, "Name must be at least 2 characters")
      .max(32)
      .optional(),
    timezone: ianaTimeZoneSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.timezone !== undefined, {
    message: "At least one profile field is required",
  })
