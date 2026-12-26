import * as React from "react"
import type { TodayItemDTO } from "@/types"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"

import { DashboardMutationConflictError } from "@/lib/domain/dashboard"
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

it("shows feedback when an Undo action conflicts with a newer update", async () => {
  const mutate = jest
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new DashboardMutationConflictError())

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

  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1))
  const undoToast = mockToast.mock.calls[0][0] as {
    action: React.ReactElement<{ onClick: () => void }>
  }

  await act(async () => {
    undoToast.action.props.onClick()
  })

  await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(2))
  expect(mockToast).toHaveBeenLastCalledWith(
    expect.objectContaining({
      title: "撤销失败",
      description: "此事项还有更新正在处理中，请稍候再试。",
      variant: "destructive",
    })
  )
})
