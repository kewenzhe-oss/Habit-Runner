import {
  calendarDateSchema,
  getSafeExternalUrl,
  ianaTimeZoneSchema,
} from "@/lib/validations/common"
import { itemCreateSchema, itemUpdateSchema } from "@/lib/validations/item"

describe("validation primitives & item update schema", () => {
  it("accepts real calendar dates and rejects impossible dates", () => {
    expect(calendarDateSchema.safeParse("2026-12-09").success).toBe(true)
    expect(calendarDateSchema.safeParse("2024-02-29").success).toBe(true)
    expect(calendarDateSchema.safeParse("2026-02-31").success).toBe(false)
    expect(calendarDateSchema.safeParse("2026-13-01").success).toBe(false)
    expect(calendarDateSchema.safeParse("9999-99-99").success).toBe(false)
  })

  it("validates IANA time zones", () => {
    expect(ianaTimeZoneSchema.safeParse("UTC").success).toBe(true)
    expect(ianaTimeZoneSchema.safeParse("Asia/Shanghai").success).toBe(true)
    expect(ianaTimeZoneSchema.safeParse("America/New_York").success).toBe(true)
    expect(ianaTimeZoneSchema.safeParse("Mars/Olympus_Mons").success).toBe(
      false
    )
  })

  it("allows only https external URLs in getSafeExternalUrl", () => {
    expect(getSafeExternalUrl("https://example.com/path?a=1")).toBe(
      "https://example.com/path?a=1"
    )
    expect(getSafeExternalUrl("javascript:alert(1)")).toBeNull()
    expect(getSafeExternalUrl("http://example.com")).toBeNull()
    expect(getSafeExternalUrl("data:text/html,<script>")).toBeNull()
  })

  it("does not inject default layer=LIFE during partial itemUpdateSchema parse", () => {
    const parsed = itemUpdateSchema.parse({ dueDate: "2026-12-10" })
    expect(parsed).toEqual({ dueDate: "2026-12-10" })
    expect("layer" in parsed).toBe(false)

    const cleared = itemUpdateSchema.parse({
      whyPrompt: null,
      dueDate: null,
      toolLinks: [],
    })
    expect(cleared).toEqual({
      whyPrompt: null,
      dueDate: null,
      toolLinks: [],
    })
  })

  it("rejects duplicate energyLevel values in actionPresets", () => {
    const result = itemCreateSchema.safeParse({
      title: "Morning stretch",
      type: "HABIT",
      actionPresets: [
        { energyLevel: "NORMAL", actionText: "10 min" },
        { energyLevel: "NORMAL", actionText: "15 min" },
      ],
    })
    expect(result.success).toBe(false)
  })
})
