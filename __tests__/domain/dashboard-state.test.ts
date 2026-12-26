import type { TodayItemDTO } from "@/types"

import {
  isHabitCompleteForToday,
  isHabitInTodayFocus,
  isHabitRecordedForToday,
} from "@/lib/domain/dashboard"

function habit(overrides: Partial<TodayItemDTO> = {}): TodayItemDTO {
  return {
    id: "habit",
    title: "Read",
    type: "HABIT",
    layer: "LIFE",
    priority: "NORMAL",
    status: "ACTIVE",
    sortOrder: 0,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    actionPresets: [],
    toolLinks: [],
    actionStreak: 0,
    rhythmStreak: 0,
    isScheduledToday: false,
    todayCheckIn: null,
    ...overrides,
  }
}

describe("dashboard habit state", () => {
  it("keeps an unrecorded fixed off-day out of today's focus", () => {
    const item = habit()

    expect(isHabitInTodayFocus(item)).toBe(false)
    expect(isHabitRecordedForToday(item)).toBe(false)
    expect(isHabitCompleteForToday(item)).toBe(false)
  })

  it("keeps an off-day visible when the user explicitly records it", () => {
    const item = habit({
      todayCheckIn: {
        id: "check-in",
        status: "REST",
        actualAmount: 0,
        actualEnergy: "REST",
        actionText: "Rest",
        notes: null,
      },
    })

    expect(isHabitInTodayFocus(item)).toBe(true)
    expect(isHabitRecordedForToday(item)).toBe(true)
    expect(isHabitCompleteForToday(item)).toBe(true)
  })

  it("treats a met flexible weekly target as today's completed rhythm", () => {
    const item = habit({
      isScheduledToday: true,
      weeklyTarget: 4,
      isWeeklyTargetMet: true,
    })

    expect(isHabitRecordedForToday(item)).toBe(true)
    expect(isHabitCompleteForToday(item)).toBe(true)
  })

  it("does not count a lapsed occurrence as a completed rhythm", () => {
    const item = habit({
      isScheduledToday: true,
      todayCheckIn: {
        id: "check-in",
        status: "LAPSED",
        actualAmount: 0,
        actualEnergy: "LOW",
        actionText: "Lapsed",
        notes: null,
      },
    })

    expect(isHabitRecordedForToday(item)).toBe(true)
    expect(isHabitCompleteForToday(item)).toBe(false)
  })
})
