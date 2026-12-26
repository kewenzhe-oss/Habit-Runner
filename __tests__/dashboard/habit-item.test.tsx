import { TodayItemDTO } from "@/types"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"

import { HabitItem } from "@/components/dashboard/habit-item"
import { RecordActionModal } from "@/components/dashboard/record-action-modal"

describe("HabitItem", () => {
  const mockHabit: TodayItemDTO = {
    priority: "NORMAL",
    sortOrder: 0,
    createdAt: "2026-08-01T00:00:00.000Z",
    id: "habit_1",
    title: "每日深度阅读",
    whyPrompt: "保持专注思考",
    type: "HABIT",
    layer: "SIGNAL",
    customCategory: "学习与输入",
    status: "ACTIVE",
    colorCode: "#8B5CF6",
    dueDate: null,
    unitType: "TIME",
    targetAmount: 20,
    unitLabel: "分钟",
    recommendedAction: "阅读20分钟",
    actionPresets: [
      {
        id: "p1",
        itemId: "habit_1",
        energyLevel: "HIGH",
        actionText: "深度阅读45分钟",
        description: null,
      },
      {
        id: "p2",
        itemId: "habit_1",
        energyLevel: "NORMAL",
        actionText: "阅读20分钟",
        description: null,
      },
      {
        id: "p3",
        itemId: "habit_1",
        energyLevel: "LOW",
        actionText: "读1段文字",
        description: null,
      },
      {
        id: "p4",
        itemId: "habit_1",
        energyLevel: "REST",
        actionText: "有意识休整",
        description: null,
      },
    ],
    recommendedTool: null,
    toolLinks: [],
    todayCheckIn: null,
    actionStreak: 3,
    rhythmStreak: 5,
    maintainedDays: 0,
  }

  const binaryHabit: TodayItemDTO = {
    ...mockHabit,
    unitType: "BINARY",
    targetAmount: 1,
    unitLabel: "次",
  }

  afterEach(() => {
    jest.restoreAllMocks()
  })

  test("opens recording for a measured habit without assuming its full goal", () => {
    const onOpenRecord = jest.fn()
    global.fetch = jest.fn()
    render(
      <HabitItem
        item={mockHabit}
        onOpenRecord={onOpenRecord}
        onRefresh={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    expect(screen.getByText("每日深度阅读")).toBeInTheDocument()
    const recordButton = screen.getByRole("button", {
      name: "记录“每日深度阅读”",
    })
    expect(recordButton).toHaveTextContent("记录")
    expect(
      screen.queryByRole("button", { name: "一键完成“每日深度阅读”" })
    ).toBeNull()
    fireEvent.click(recordButton)
    expect(onOpenRecord).toHaveBeenCalledWith(mockHabit)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  test("one-tap check-in remains available for binary habits", async () => {
    const onOpenRecord = jest.fn()
    const onCheckInLaunch = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "c_new",
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        streaks: { actionStreak: 4, rhythmStreak: 6 },
      }),
    }) as jest.Mock

    render(
      <HabitItem
        item={binaryHabit}
        onOpenRecord={onOpenRecord}
        onRefresh={jest.fn()}
        onCheckInLaunch={onCheckInLaunch}
        dateStr="2026-08-28"
      />
    )

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "一键完成“每日深度阅读”" })
      )
    })

    expect(onOpenRecord).not.toHaveBeenCalled()
    expect(onCheckInLaunch).toHaveBeenCalledWith(
      "habit_1",
      expect.any(HTMLElement),
      "signal"
    )
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ actualAmount: 1, date: "2026-08-28" }),
      })
    )
  })

  test("restores keyboard focus after a one-tap check-in finishes", async () => {
    let resolveFetch: ((value: unknown) => void) | undefined
    global.fetch = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve
        })
    ) as jest.Mock

    render(
      <HabitItem
        item={binaryHabit}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    const toggle = screen.getByRole("button", {
      name: "一键完成“每日深度阅读”",
    })
    toggle.focus()
    fireEvent.click(toggle)
    expect(toggle).toBeDisabled()

    toggle.removeAttribute("disabled")
    toggle.blur()
    expect(toggle).not.toHaveFocus()

    await act(async () => {
      resolveFetch?.({
        ok: true,
        json: async () => ({
          id: "c_focus",
          status: "COMPLETED",
          actualEnergy: "NORMAL",
          streaks: { actionStreak: 4, rhythmStreak: 6 },
        }),
      })
    })

    await waitFor(() => expect(toggle).toHaveFocus())
  })

  test("one-tap undo sends DELETE when habit is already checked in", async () => {
    const onCheckInUndo = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        deleted: true,
        date: "2026-08-28",
        streaks: { actionStreak: 2, rhythmStreak: 4 },
      }),
    }) as jest.Mock

    const completedMock: TodayItemDTO = {
      ...binaryHabit,
      todayCheckIn: {
        id: "c1",
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actionText: "已完成",
        notes: null,
      },
    }

    render(
      <HabitItem
        item={completedMock}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
        onCheckInUndo={onCheckInUndo}
        dateStr="2026-08-28"
      />
    )

    const undoBtn = screen.getByRole("button", {
      name: "撤销今日“每日深度阅读”的记录",
    })
    expect(undoBtn).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByTitle("已完成 — 点击撤销")).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(undoBtn)
    })

    expect(onCheckInUndo).toHaveBeenCalledWith("habit_1")
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin?date=2026-08-28",
      expect.objectContaining({ method: "DELETE" })
    )
  })

  test("opens detail record modal when clicking row body", () => {
    const onOpenRecord = jest.fn()
    render(
      <HabitItem
        item={mockHabit}
        onOpenRecord={onOpenRecord}
        onRefresh={jest.fn()}
      />
    )

    fireEvent.click(screen.getByText(/目标 20 分钟/))
    expect(onOpenRecord).toHaveBeenCalledWith(mockHabit)
  })

  test("opens detail modal instead of silent delete when undoing a check-in with rich notes", async () => {
    const onOpenRecord = jest.fn()
    global.fetch = jest.fn() as jest.Mock
    const notedHabit: TodayItemDTO = {
      ...binaryHabit,
      todayCheckIn: {
        id: "c_note",
        status: "COMPLETED",
        actualEnergy: "HIGH",
        actualAmount: 30,
        notes: "读完第三章，很有收获",
      },
    }

    render(
      <HabitItem
        item={notedHabit}
        onOpenRecord={onOpenRecord}
        onRefresh={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "撤销今日“每日深度阅读”的记录" })
      )
    })

    expect(onOpenRecord).toHaveBeenCalledWith(notedHabit)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  test("renders keyboard-focusable adjust button for habits", () => {
    const onOpenRecord = jest.fn()
    render(
      <HabitItem
        item={mockHabit}
        onOpenRecord={onOpenRecord}
        onRefresh={jest.fn()}
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "记录“每日深度阅读”" }))
    expect(onOpenRecord).toHaveBeenCalledWith(mockHabit)
  })

  test("renders Rest state with explicit rest tooltip and streak label", () => {
    const restMock: TodayItemDTO = {
      ...mockHabit,
      actionStreak: 12,
      rhythmStreak: 12,
      todayCheckIn: {
        id: "c2",
        status: "REST",
        actualEnergy: "REST",
        actionText: "今日有意识休整恢复",
        restReasonTag: "身体疲惫",
        notes: null,
      },
    }

    render(
      <HabitItem
        item={restMock}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
      />
    )

    expect(
      screen.getByRole("button", { name: "调整“每日深度阅读”的记录" })
    ).toBeInTheDocument()
    expect(screen.getByText("身体疲惫")).toBeInTheDocument()
    expect(screen.getByText(/连续 12 天/)).toBeInTheDocument()
  })

  test("saves only the actual amount chosen, and clearing it disables saving", async () => {
    const onOpenChange = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "saved", status: "COMPLETED", actualAmount: 3 }),
    })

    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    const amount = screen.getByRole("spinbutton", { name: "完成量" })
    const save = screen.getByRole("button", { name: "保存记录" })
    expect(amount).toHaveValue(null)
    expect(save).toBeDisabled()
    fireEvent.change(amount, { target: { value: "20" } })
    expect(save).toBeEnabled()
    fireEvent.change(amount, { target: { value: "" } })
    expect(save).toBeDisabled()
    fireEvent.change(amount, { target: { value: "3" } })

    await act(async () => fireEvent.click(save))

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin",
      expect.objectContaining({
        body: JSON.stringify({
          actualAmount: 3,
          restReasonTag: null,
          date: "2026-08-28",
        }),
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test("records an intentional rest with zero actual amount", async () => {
    const onOpenChange = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "rest",
        status: "REST",
        actualAmount: 0,
        actualEnergy: "REST",
      }),
    })

    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "今天休整" }))
    const saveRest = screen.getByRole("button", { name: "保存休整" })
    expect(saveRest).toBeEnabled()

    await act(async () => fireEvent.click(saveRest))

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin",
      expect.objectContaining({
        body: JSON.stringify({
          actualAmount: 0,
          restReasonTag: "主动休整",
          date: "2026-08-28",
        }),
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test("does not render external link icon when item has no tool links", () => {
    render(
      <HabitItem
        item={mockHabit}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
      />
    )

    expect(screen.queryByTitle(/readselah\.org/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/打开关联工具/)).not.toBeInTheDocument()
  })

  test("renders external tool link icon with domain tooltip and target blank when toolLinks exist", () => {
    const habitWithTool: TodayItemDTO = {
      ...mockHabit,
      toolLinks: [
        {
          id: "tl1",
          itemId: "habit_1",
          title: "Selah Bible",
          url: "https://www.readselah.org/workspace",
          energyLevel: null,
          description: null,
          sortOrder: 0,
        },
      ],
    }

    render(
      <HabitItem
        item={habitWithTool}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
      />
    )

    const linkEl = screen.getByTitle("Selah Bible (readselah.org)")
    expect(linkEl).toBeInTheDocument()
    expect(linkEl).toHaveAttribute(
      "href",
      "https://www.readselah.org/workspace"
    )
    expect(linkEl).toHaveAttribute("target", "_blank")
    expect(linkEl).toHaveAttribute("rel", "noopener noreferrer")
    expect(linkEl).toHaveAttribute(
      "aria-label",
      expect.stringContaining("readselah.org")
    )
  })
})
