import * as React from "react"
import type { TodayItemDTO } from "@/types"
import { act, fireEvent, render, screen } from "@testing-library/react"

import { HabitItem } from "@/components/dashboard/habit-item"

const mockToast = jest.fn()

jest.mock("@/components/ui/use-toast", () => ({
  toast: (...args: unknown[]) => mockToast(...args),
}))

const checkedHabit: TodayItemDTO = {
  priority: "NORMAL",
  sortOrder: 0,
  createdAt: "2026-08-01T00:00:00.000Z",
  id: "habit_conflict",
  title: "每日步行",
  type: "HABIT",
  layer: "BODY",
  customCategory: "健康",
  status: "ACTIVE",
  dueDate: null,
  unitType: "BINARY",
  targetAmount: 1,
  unitLabel: "次",
  actionPresets: [],
  toolLinks: [],
  todayCheckIn: {
    id: "checkin_1",
    status: "COMPLETED",
    actualEnergy: "NORMAL",
  },
  actionStreak: 1,
  rhythmStreak: 1,
  maintainedDays: 0,
}

afterEach(() => {
  mockToast.mockReset()
})

it("undoes without showing a toast", async () => {
  const mutate = jest.fn().mockResolvedValue(undefined)

  render(
    <HabitItem
      item={checkedHabit}
      onOpenRecord={jest.fn()}
      onRefresh={jest.fn()}
      onMutate={mutate}
      dateStr="2026-08-28"
    />
  )

  await act(async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "撤销今日“每日步行”的记录" })
    )
  })

  expect(mockToast).not.toHaveBeenCalled()
  expect(screen.getByRole("status")).toHaveTextContent("已撤销今日记录")
})
