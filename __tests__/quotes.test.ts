import {
  DAILY_QUOTES,
  DAILY_QUOTES_ZH,
  getDailyQuote,
  getRandomQuote,
} from "@/lib/quotes"

describe("quotes pool & selection", () => {
  it("contains over 100 unique, concise Chinese Daily Fuel quotes", () => {
    expect(DAILY_QUOTES_ZH.length).toBeGreaterThanOrEqual(100)

    const seen = new Set<string>()
    for (const item of DAILY_QUOTES_ZH) {
      const q = item.quote.trim()
      const a = item.author.trim()
      expect(q.length).toBeGreaterThan(0)
      expect(q.length).toBeLessThanOrEqual(45)
      expect(a.length).toBeGreaterThan(0)
      expect(seen.has(q)).toBe(false)
      seen.add(q)
    }
  })

  it("keeps the English quote pool populated", () => {
    expect(DAILY_QUOTES.length).toBeGreaterThanOrEqual(200)
  })

  it("returns a deterministic Chinese daily quote per date with variety across days", () => {
    const first = getDailyQuote("2026-12-06", "zh")
    const second = getDailyQuote("2026-12-06", "zh")
    expect(first).toEqual(second)
    expect(DAILY_QUOTES_ZH).toContainEqual(first)

    const distinctAcross30Days = new Set<string>()
    for (let day = 1; day <= 30; day++) {
      const dateStr = `2026-12-${String(day).padStart(2, "0")}`
      distinctAcross30Days.add(getDailyQuote(dateStr, "zh").quote)
    }
    expect(distinctAcross30Days.size).toBeGreaterThan(10)
  })

  it("returns a different Chinese quote when shuffling", () => {
    const current = getDailyQuote("2026-12-06", "zh")
    const next = getRandomQuote(current.quote, "zh")
    expect(next.quote).not.toBe(current.quote)
    expect(DAILY_QUOTES_ZH).toContainEqual(next)
  })
})
