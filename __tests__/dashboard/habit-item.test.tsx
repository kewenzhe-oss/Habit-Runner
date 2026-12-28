import * as React from "react"
import { TodayItemDTO } from "@/types"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import type { MutateDashboardItem } from "@/lib/domain/dashboard"
import { toast } from "@/components/ui/use-toast"
import { HabitItem } from "@/components/dashboard/habit-item"
import { RecordActionModal } from "@/components/dashboard/record-action-modal"

jest.mock("@/components/ui/use-toast", () => {
  const actual = jest.requireActual("@/components/ui/use-toast")
  return { ...actual, toast: jest.fn(actual.toast) }
})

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
    expect(recordButton).toHaveTextContent("每日深度阅读")
    expect(
      screen.queryByRole("button", { name: "一键完成“每日深度阅读”" })
    ).toBeNull()
    fireEvent.click(recordButton)
    expect(onOpenRecord).toHaveBeenCalledWith(
      mockHabit,
      expect.any(HTMLButtonElement)
    )
    expect(global.fetch).not.toHaveBeenCalled()
  })

  test("one-tap check-in remains available for binary habits", async () => {
    const onOpenRecord = jest.fn()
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
        dateStr="2026-08-28"
      />
    )

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "一键完成“每日深度阅读”" })
      )
    })

    expect(onOpenRecord).not.toHaveBeenCalled()
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          date: "2026-08-28",
          expectedCheckInId: null,
          expectedVersion: null,
          expectedUpdatedAt: null,
          actualAmount: 1,
          locale: "zh",
        }),
      })
    )
  })

  test("keeps the quick control focused until persistence finishes", async () => {
    const onSaveRefresh = jest.fn()
    let resolveRequest!: (value: unknown) => void
    global.fetch = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve
        })
    ) as jest.Mock

    render(
      <HabitItem
        item={binaryHabit}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
        onSaveRefresh={onSaveRefresh}
        dateStr="2026-08-28"
      />
    )

    const button = screen.getByRole("button", {
      name: "一键完成“每日深度阅读”",
    })
    button.focus()
    fireEvent.click(button)
    expect(button).toHaveFocus()
    expect(button).toHaveAttribute("aria-disabled", "true")
    expect(onSaveRefresh).not.toHaveBeenCalled()

    await act(async () => {
      resolveRequest({
        ok: true,
        json: async () => ({
          id: "c_new",
          version: 1,
          status: "COMPLETED",
          actualEnergy: "NORMAL",
        }),
      })
    })

    expect(button).toHaveFocus()
    expect(button).not.toHaveAttribute("aria-disabled")
    expect(onSaveRefresh).toHaveBeenCalledTimes(1)
  })

  test("keeps binary rows compact before and after a one-tap check-in", () => {
    const completedBinary: TodayItemDTO = {
      ...binaryHabit,
      actionStreak: 4,
      rhythmStreak: 4,
      todayCheckIn: {
        id: "c_binary",
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actionText: "已完成",
        notes: null,
        updatedAt: "2026-08-28T08:00:00.000Z",
      },
    }

    const { rerender } = render(
      <HabitItem
        item={binaryHabit}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
      />
    )

    expect(
      screen.getByRole("button", { name: "一键完成“每日深度阅读”" })
    ).toHaveAttribute("data-row-action")
    expect(screen.getByText("阅读20分钟")).toBeInTheDocument()

    rerender(
      <HabitItem
        item={completedBinary}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
      />
    )

    expect(
      screen.getByRole("button", { name: "撤销今日“每日深度阅读”的记录" })
    ).toHaveAttribute("aria-pressed", "true")
    expect(screen.queryByText(/阅读20分钟/)).not.toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "撤销今日“每日深度阅读”的记录" })
    ).not.toHaveAccessibleDescription(/阅读20分钟/)
  })

  test("keeps the saved amount in the row and the full next intent in the record", () => {
    const recorded: TodayItemDTO = {
      ...mockHabit,
      tomorrowHint: "先读一章",
      todayCheckIn: {
        id: "saved",
        version: 2,
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actualAmount: 9,
        nextIntent: "明天先准备两分钟",
      },
    }
    const { container, rerender } = render(
      <HabitItem
        item={mockHabit}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
      />
    )
    const summary = container.querySelector("[data-habit-detail]")
    rerender(
      <HabitItem
        item={recorded}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
      />
    )
    expect(container.querySelector("[data-habit-detail]")).toBe(summary)
    expect(summary).toHaveTextContent("9 分钟")
    expect(summary).not.toHaveTextContent(/连续|明天先准备两分钟/)
    expect(screen.getByText("9 分钟")).not.toHaveClass("truncate")
    expect(
      screen.getByRole("button", { name: "调整“每日深度阅读”的记录" })
    ).toHaveAccessibleDescription("9 分钟")

    render(
      <RecordActionModal
        item={recorded}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
      />
    )
    expect(screen.getByText("连续 5 天")).toBeVisible()
    expect(screen.getByText("先读一章")).toBeVisible()
    expect(screen.getByDisplayValue("明天先准备两分钟")).toBeVisible()
  })

  test("returns focus to the record trigger without changing scroll", async () => {
    const user = userEvent.setup()
    const focusSpy = jest.spyOn(HTMLElement.prototype, "focus")

    function RecordFocusHarness() {
      const [open, setOpen] = React.useState(false)
      const triggerRef = React.useRef<HTMLButtonElement>(null)

      return (
        <>
          <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>
            開啟記錄
          </button>
          <RecordActionModal
            item={mockHabit}
            open={open}
            onOpenChange={setOpen}
            onSuccess={jest.fn()}
            getReturnFocus={() => triggerRef.current}
          />
        </>
      )
    }

    render(<RecordFocusHarness />)

    const trigger = screen.getByRole("button", { name: "開啟記錄" })
    await user.click(trigger)
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "每日深度阅读" })
      ).toHaveFocus()
    )
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })

    await user.keyboard("{Escape}")

    await waitFor(() => expect(trigger).toHaveFocus())
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  test("a one-tap check-in leaves focus where the user moved it", async () => {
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
    expect(toggle).toHaveAttribute("aria-disabled", "true")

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

    expect(toggle).not.toHaveFocus()
  })

  test("one-tap undo sends DELETE when habit is already checked in", async () => {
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
        version: 6,
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actionText: "已完成",
        notes: null,
        updatedAt: "2026-08-28T08:00:00.000Z",
      },
    }

    render(
      <HabitItem
        item={completedMock}
        onOpenRecord={jest.fn()}
        onRefresh={jest.fn()}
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

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin?date=2026-08-28&expectedCheckInId=c1&expectedVersion=6",
      expect.objectContaining({
        method: "DELETE",
        headers: expect.objectContaining({
          "Idempotency-Key": expect.any(String),
        }),
      })
    )
  })

  test("opens the same record sheet from the row title or goal", () => {
    const onOpenRecord = jest.fn()
    render(
      <HabitItem
        item={mockHabit}
        onOpenRecord={onOpenRecord}
        onRefresh={jest.fn()}
      />
    )

    fireEvent.click(screen.getByText(/目标 20 分钟/))
    fireEvent.click(screen.getByText("每日深度阅读"))
    expect(onOpenRecord).toHaveBeenCalledTimes(2)
    expect(onOpenRecord).toHaveBeenCalledWith(
      mockHabit,
      screen.getByRole("button", { name: "记录“每日深度阅读”" })
    )
  })

  test("does not open a second record flow while a save is pending", () => {
    const onOpenRecord = jest.fn()
    render(
      <HabitItem
        item={mockHabit}
        onOpenRecord={onOpenRecord}
        onRefresh={jest.fn()}
        isPending
      />
    )

    const recordButton = screen.getByRole("button", {
      name: "记录“每日深度阅读”",
    })
    expect(recordButton).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(recordButton)
    fireEvent.click(screen.getByText("每日深度阅读"))

    expect(onOpenRecord).not.toHaveBeenCalled()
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
        screen.getByRole("button", { name: "查看今日“每日深度阅读”的记录" })
      )
    })

    expect(screen.getByTitle("已记录明细 — 点击查看或调整")).toBeInTheDocument()
    expect(onOpenRecord).toHaveBeenCalledWith(
      notedHabit,
      expect.any(HTMLButtonElement)
    )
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
    expect(onOpenRecord).toHaveBeenCalledWith(
      mockHabit,
      expect.any(HTMLButtonElement)
    )
  })

  test("keeps a rest result short and shows the full reason in the log", () => {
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
    expect(screen.getByText("已休整")).toBeVisible()
    expect(screen.queryByText("身体疲惫")).not.toBeInTheDocument()

    render(
      <RecordActionModal
        item={restMock}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
      />
    )
    expect(screen.getByText("身体疲惫")).toBeVisible()
    expect(screen.getByText("连续 12 天")).toBeVisible()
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
          date: "2026-08-28",
          expectedCheckInId: null,
          expectedVersion: null,
          expectedUpdatedAt: null,
          actualAmount: 3,
          restReasonTag: null,
          locale: "zh",
        }),
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test("closes a new amount record while saving and restores a failed draft", async () => {
    const second = { ...mockHabit, id: "habit_2", title: "晨间练习" }
    const send = new Map<string, (response: unknown) => void>()
    global.fetch = jest.fn(
      (url: string) =>
        new Promise((resolve) => {
          send.set(url, resolve)
        })
    ) as jest.Mock
    const onMutate: MutateDashboardItem = jest.fn(
      async (_item, _optimistic, save) => {
        await save()
      }
    )
    function Harness() {
      const [item, setItem] = React.useState(mockHabit)
      const [open, setOpen] = React.useState(true)
      return (
        <>
          <button
            onClick={() => {
              setItem(mockHabit)
              setOpen(true)
            }}
          >
            第一条
          </button>
          <button
            onClick={() => {
              setItem(second)
              setOpen(true)
            }}
          >
            第二条
          </button>
          <RecordActionModal
            item={item}
            open={open}
            onOpenChange={setOpen}
            onSuccess={jest.fn()}
            onMutate={onMutate}
            dateStr="2026-08-28"
            saveNewAmountsInBackground
          />
        </>
      )
    }

    render(<Harness />)
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "7" } })
    fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(onMutate).toHaveBeenCalledWith(
      mockHabit,
      expect.objectContaining({
        todayCheckIn: expect.objectContaining({
          id: "pending-habit_1",
          actualAmount: 7,
        }),
      }),
      expect.any(Function)
    )

    fireEvent.click(screen.getByRole("button", { name: "第二条" }))
    expect(screen.getByRole("spinbutton")).toHaveValue(null)
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "3" } })
    fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(send.size).toBe(2)

    await act(async () => {
      send.get("/api/items/habit_1/checkin")?.({ ok: false, status: 400 })
      send.get("/api/items/habit_2/checkin")?.({
        ok: true,
        json: async () => ({
          id: "saved",
          status: "COMPLETED",
          actualAmount: 3,
        }),
      })
    })
    fireEvent.click(screen.getByRole("button", { name: "第一条" }))
    expect(screen.getByRole("spinbutton")).toHaveValue(7)
    expect(screen.getByRole("button", { name: "保存记录" })).toBeEnabled()
  })

  test("sends the record version so an older sheet cannot overwrite a newer tab", async () => {
    const expectedUpdatedAt = "2026-08-28T08:00:00.000Z"
    const expectedVersion = 4
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "saved",
        status: "COMPLETED",
        actualAmount: 10,
        updatedAt: "2026-08-28T08:01:00.000Z",
      }),
    })

    render(
      <RecordActionModal
        item={{
          ...mockHabit,
          todayCheckIn: {
            id: "existing",
            version: expectedVersion,
            status: "COMPLETED",
            actualEnergy: "NORMAL",
            actualAmount: 10,
            updatedAt: expectedUpdatedAt,
          },
        }}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    )

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin",
      expect.objectContaining({
        body: expect.stringMatching(
          new RegExp(
            `"expectedCheckInId":"existing".*"expectedVersion":${expectedVersion}`
          )
        ),
      })
    )
  })

  test("blocks an open draft when a background refresh exposes a newer revision", async () => {
    const openedItem: TodayItemDTO = {
      ...mockHabit,
      todayCheckIn: {
        id: "existing",
        version: 1,
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actualAmount: 6,
        updatedAt: "2026-08-28T08:00:00.000Z",
      },
    }
    const refreshedItem: TodayItemDTO = {
      ...openedItem,
      todayCheckIn: {
        ...openedItem.todayCheckIn!,
        version: 2,
        actualAmount: 10,
        updatedAt: "2026-08-28T08:05:00.000Z",
      },
    }

    const { rerender } = render(
      <RecordActionModal
        item={openedItem}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )
    const amount = screen.getByRole("spinbutton", { name: "完成量" })
    fireEvent.change(amount, { target: { value: "7" } })

    rerender(
      <RecordActionModal
        item={refreshedItem}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    expect(screen.getByRole("alert")).toHaveTextContent(
      "这条记录已在其他页面更新"
    )
    expect(amount).toHaveValue(7)
    expect(screen.getByRole("button", { name: "保存记录" })).toBeDisabled()

    fireEvent.click(screen.getByRole("button", { name: "载入最新记录" }))

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(amount).toHaveValue(10)
    expect(screen.getByRole("button", { name: "保存记录" })).toBeEnabled()
    await waitFor(() => expect(amount).toHaveFocus())
  })

  test("blocks a draft when the target changes underneath the sheet", () => {
    const { rerender } = render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )
    const amount = screen.getByRole("spinbutton", { name: "完成量" })
    fireEvent.change(amount, { target: { value: "7" } })

    rerender(
      <RecordActionModal
        item={{ ...mockHabit, targetAmount: 30 }}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    expect(screen.getByRole("alert")).toHaveTextContent(
      "这条记录已在其他页面更新"
    )
    expect(amount).toHaveValue(7)
    expect(screen.getByRole("button", { name: "保存记录" })).toBeDisabled()
  })

  test("closes a stale sheet and asks for the latest data on conflict", async () => {
    const onOpenChange = jest.fn()
    const onSuccess = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => [],
    })

    render(
      <RecordActionModal
        item={{
          ...mockHabit,
          todayCheckIn: {
            id: "existing",
            status: "COMPLETED",
            actualEnergy: "NORMAL",
            actualAmount: 10,
            updatedAt: "2026-08-28T08:00:00.000Z",
          },
        }}
        open
        onOpenChange={onOpenChange}
        onSuccess={onSuccess}
        dateStr="2026-08-28"
      />
    )

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    )

    expect(onSuccess).toHaveBeenCalled()
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  test("preserves the draft when the server day changes before saving", async () => {
    const onOpenChange = jest.fn()
    const onSuccess = jest.fn().mockResolvedValue(true)
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ code: "DATE_CHANGED" }),
    })

    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={onSuccess}
        dateStr="2026-08-28"
      />
    )

    const amount = screen.getByRole("spinbutton", { name: "完成量" })
    fireEvent.change(amount, { target: { value: "3" } })
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    )

    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(amount).toHaveValue(3)
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "保存记录" })).toBeEnabled()
    )
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getByRole("status")).toHaveTextContent(
      "日期已切换到新的一天。你的输入仍保留"
    )
  })

  test("rebases a midnight draft onto the new day without clearing it", async () => {
    const openedItem: TodayItemDTO = {
      ...mockHabit,
      todayCheckIn: {
        id: "yesterday-checkin",
        date: "2026-08-28",
        version: 1,
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actualAmount: 4,
        updatedAt: "2026-08-28T08:00:00.000Z",
      },
    }
    let currentDate = "2026-08-28"
    let currentItem = openedItem
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ code: "DATE_CHANGED" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "new-day-checkin",
          date: "2026-08-29",
          version: 1,
          status: "COMPLETED",
          actualEnergy: "LOW",
          actualAmount: 7,
          updatedAt: "2026-08-29T08:00:00.000Z",
        }),
      })

    function RolloverRecord() {
      const [newDay, setNewDay] = React.useState(false)
      currentDate = newDay ? "2026-08-29" : "2026-08-28"
      currentItem = newDay
        ? {
            ...mockHabit,
            todayCheckIn: null,
            updatedAt: "2026-08-29T00:00:00.000Z",
          }
        : openedItem

      return (
        <RecordActionModal
          item={currentItem}
          open
          onOpenChange={jest.fn()}
          onSuccess={async () => {
            setNewDay(true)
            return true
          }}
          dateStr={currentDate}
        />
      )
    }

    render(<RolloverRecord />)

    const amount = screen.getByRole("spinbutton", { name: "完成量" })
    fireEvent.change(amount, { target: { value: "7" } })
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    )

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "保存记录" })).toBeEnabled()
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(amount).toHaveValue(7)
    expect(screen.getByRole("status")).toHaveTextContent(
      "日期已切换到新的一天。你的输入仍保留"
    )

    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    )

    expect(global.fetch).toHaveBeenCalledTimes(2)
    const retryBody = JSON.parse(
      (global.fetch as jest.Mock).mock.calls[1][1].body as string
    )
    expect(retryBody).toMatchObject({
      date: "2026-08-29",
      expectedCheckInId: null,
      expectedVersion: null,
      actualAmount: 7,
    })
  })

  test("closes quietly after persistence and offers a retry if refresh fails", async () => {
    const onOpenChange = jest.fn()
    const notify = jest.mocked(toast).mockClear()
    let resolveRefresh!: (value: boolean) => void
    const onSuccess = jest.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveRefresh = resolve
        })
    )
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "saved",
        version: 2,
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actualAmount: 3,
        updatedAt: "2026-08-28T08:01:00.000Z",
      }),
    })

    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={onSuccess}
        dateStr="2026-08-28"
      />
    )

    fireEvent.change(screen.getByRole("spinbutton", { name: "完成量" }), {
      target: { value: "3" },
    })
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    )

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(notify).not.toHaveBeenCalled()

    await act(async () => {
      resolveRefresh(false)
    })
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "已记录",
        action: expect.anything(),
      })
    )
  })

  test("keeps the sheet open for a terminal 409 conflict", async () => {
    const onOpenChange = jest.fn()
    const onSuccess = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        code: "ITEM_NOT_EDITABLE",
        message: "Archived",
      }),
    })

    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={onSuccess}
        dateStr="2026-08-28"
      />
    )

    fireEvent.change(screen.getByRole("spinbutton", { name: "完成量" }), {
      target: { value: "3" },
    })
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    )

    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(onSuccess).not.toHaveBeenCalled()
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
          date: "2026-08-28",
          expectedCheckInId: null,
          expectedVersion: null,
          expectedUpdatedAt: null,
          actualAmount: 0,
          restReasonTag: "主动休息",
          locale: "zh",
        }),
      })
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test("reopens a default rest record without expanding optional details", () => {
    render(
      <RecordActionModal
        item={{
          ...mockHabit,
          todayCheckIn: {
            id: "rest",
            version: 1,
            status: "REST",
            actualEnergy: "REST",
            actualAmount: 0,
            restReasonTag: "主动休整",
          },
        }}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
        dateStr="2026-08-28"
      />
    )

    expect(document.querySelector("details")).not.toHaveAttribute("open")
    expect(document.querySelector("summary")).toHaveTextContent(
      "记录详情与笔记"
    )
    expect(document.querySelector("summary")).not.toHaveTextContent("已填写")
    expect(screen.getByText("主动休息").closest("button")).toHaveAttribute(
      "aria-pressed",
      "true"
    )
  })

  test("submits the record form with Enter", async () => {
    const user = userEvent.setup()
    const onOpenChange = jest.fn()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: "keyboard-save",
        status: "COMPLETED",
        actualAmount: 8,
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

    const amount = screen.getByRole("spinbutton", { name: "完成量" })
    await user.type(amount, "8")
    await user.keyboard("{Enter}")

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/items/habit_1/checkin",
      expect.objectContaining({
        body: JSON.stringify({
          date: "2026-08-28",
          expectedCheckInId: null,
          expectedVersion: null,
          expectedUpdatedAt: null,
          actualAmount: 8,
          restReasonTag: null,
          locale: "zh",
        }),
      })
    )
  })

  test("retries once when the transport drops before declaring a save failed", async () => {
    const onOpenChange = jest.fn()
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "retried",
          status: "COMPLETED",
          actualAmount: 6,
        }),
      })

    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={jest.fn()}
      />
    )

    fireEvent.change(screen.getByRole("spinbutton", { name: "完成量" }), {
      target: { value: "6" },
    })
    fireEvent.click(screen.getByRole("button", { name: "保存记录" }))

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2), {
      timeout: 2000,
    })
    const firstHeaders = (global.fetch as jest.Mock).mock.calls[0][1].headers
    const retryHeaders = (global.fetch as jest.Mock).mock.calls[1][1].headers
    expect(firstHeaders["Idempotency-Key"]).toMatch(/^[\w-]{16,128}$/)
    expect(retryHeaders["Idempotency-Key"]).toBe(
      firstHeaders["Idempotency-Key"]
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  test("reuses the idempotency key when the user retries an ambiguous save", async () => {
    const onOpenChange = jest.fn()
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: "manual-retry",
          version: 1,
          status: "COMPLETED",
          actualAmount: 6,
        }),
      })

    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={jest.fn()}
      />
    )

    fireEvent.change(screen.getByRole("spinbutton", { name: "完成量" }), {
      target: { value: "6" },
    })
    fireEvent.click(screen.getByRole("button", { name: "保存记录" }))

    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2), {
      timeout: 2500,
    })
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "保存记录" })).toBeEnabled()
    )

    fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3))

    const firstHeaders = (global.fetch as jest.Mock).mock.calls[0][1].headers
    const manualRetryHeaders = (global.fetch as jest.Mock).mock.calls[2][1]
      .headers
    expect(manualRetryHeaders["Idempotency-Key"]).toBe(
      firstHeaders["Idempotency-Key"]
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  test("caps the reflection field at the server validation limit", () => {
    render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={jest.fn()}
        onSuccess={jest.fn()}
      />
    )

    fireEvent.click(screen.getByText("记录详情与笔记"))
    expect(screen.getByRole("textbox", { name: "今天的感想" })).toHaveAttribute(
      "maxlength",
      "500"
    )
  })

  test("allows safe dismissal without duplicating a slow mutation", async () => {
    const onOpenChange = jest.fn()
    let finishMutation!: () => void
    const onMutate = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finishMutation = resolve
        })
    )

    function DismissibleRecord() {
      const [open, setOpen] = React.useState(true)
      return (
        <RecordActionModal
          item={mockHabit}
          open={open}
          onOpenChange={(next) => {
            onOpenChange(next)
            setOpen(next)
          }}
          onSuccess={jest.fn()}
          onMutate={onMutate}
          dateStr="2026-08-28"
        />
      )
    }

    render(<DismissibleRecord />)

    fireEvent.change(screen.getByRole("spinbutton", { name: "完成量" }), {
      target: { value: "5" },
    })
    const form = screen
      .getByRole("button", { name: "保存记录" })
      .closest("form")
    expect(form).not.toBeNull()
    fireEvent.submit(form!)
    fireEvent.submit(form!)

    expect(onMutate).toHaveBeenCalledTimes(1)
    expect(onMutate).toHaveBeenCalledWith(mockHabit, {}, expect.any(Function))
    const close = screen.getByRole("button", { name: "关闭" })
    expect(close).toBeEnabled()
    fireEvent.click(close)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

    await act(async () => {
      finishMutation()
    })

    expect(onOpenChange).toHaveBeenCalledTimes(1)
  })

  test("does not close a newer sheet when a dismissed save finishes", async () => {
    const onOpenChange = jest.fn()
    let finishMutation!: () => void
    const onMutate = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          finishMutation = resolve
        })
    )
    const { rerender } = render(
      <RecordActionModal
        item={mockHabit}
        open
        onOpenChange={onOpenChange}
        onSuccess={jest.fn()}
        onMutate={onMutate}
        dateStr="2026-08-28"
      />
    )

    fireEvent.change(screen.getByRole("spinbutton", { name: "完成量" }), {
      target: { value: "5" },
    })
    fireEvent.click(screen.getByRole("button", { name: "保存记录" }))
    fireEvent.click(screen.getByRole("button", { name: "关闭" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    onOpenChange.mockClear()

    rerender(
      <RecordActionModal
        item={{ ...mockHabit, id: "habit_2", title: "另一个习惯" }}
        open
        onOpenChange={onOpenChange}
        onSuccess={jest.fn()}
        onMutate={onMutate}
        dateStr="2026-08-28"
      />
    )
    await act(async () => {
      finishMutation()
    })

    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })

  test("keeps the submitted values when a record save fails", async () => {
    const onOpenChange = jest.fn()
    global.fetch = jest.fn().mockRejectedValue(new Error("Offline"))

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
    fireEvent.change(amount, { target: { value: "7" } })
    fireEvent.click(screen.getByRole("button", { name: "保存记录" }))

    await waitFor(() => expect(amount).toHaveValue(7))
    expect(onOpenChange).not.toHaveBeenCalled()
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

  test("moves focus to the adjacent row after deleting an item", async () => {
    const user = userEvent.setup()
    const secondHabit: TodayItemDTO = {
      ...binaryHabit,
      id: "habit_2",
      title: "第二项行动",
    }
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    }) as jest.Mock

    function DeletionHarness() {
      const initialItems = React.useMemo(() => [binaryHabit, secondHabit], [])
      const [items, setItems] = React.useState(initialItems)
      const mutate: MutateDashboardItem = React.useCallback(
        async (target, _optimistic, save) => {
          await save()
          setItems((current) =>
            current.filter((candidate) => candidate.id !== target.id)
          )
        },
        []
      )

      return (
        <section tabIndex={-1}>
          {items.map((item) => (
            <HabitItem
              key={item.id}
              item={item}
              onOpenRecord={jest.fn()}
              onRefresh={jest.fn()}
              onMutate={mutate}
              dateStr="2026-08-28"
            />
          ))}
        </section>
      )
    }

    render(<DeletionHarness />)

    await user.click(screen.getAllByRole("button", { name: /更多操作/ })[0])
    await user.click(screen.getByRole("menuitem", { name: "删除" }))
    await user.click(screen.getByRole("button", { name: "删除" }))

    const secondTask = screen.getByRole("button", {
      name: "一键完成“第二项行动”",
    })
    await waitFor(() => expect(secondTask).toHaveFocus())
    expect(screen.queryByText("每日深度阅读")).not.toBeInTheDocument()
  })

  test("moves focus to a stable dashboard target when the final row is deleted", async () => {
    const user = userEvent.setup()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    }) as jest.Mock

    function FinalRowDeletionHarness() {
      const [items, setItems] = React.useState([binaryHabit])
      const fallbackRef = React.useRef<HTMLButtonElement>(null)
      const mutate: MutateDashboardItem = React.useCallback(
        async (target, _optimistic, save) => {
          await save()
          setItems((current) =>
            current.filter((candidate) => candidate.id !== target.id)
          )
        },
        []
      )

      return (
        <>
          <button ref={fallbackRef} type="button" tabIndex={-1}>
            今日日常
          </button>
          {items.length > 0 && (
            <section>
              {items.map((item) => (
                <HabitItem
                  key={item.id}
                  item={item}
                  onOpenRecord={jest.fn()}
                  onRefresh={jest.fn()}
                  onMutate={mutate}
                  getRemoveFocusFallback={() => fallbackRef.current}
                  dateStr="2026-08-28"
                />
              ))}
            </section>
          )}
        </>
      )
    }

    render(<FinalRowDeletionHarness />)

    await user.click(screen.getByRole("button", { name: /更多操作/ }))
    await user.click(screen.getByRole("menuitem", { name: "删除" }))
    await user.click(screen.getByRole("button", { name: "删除" }))

    const fallback = screen.getByRole("button", { name: "今日日常" })
    await waitFor(() => expect(fallback).toHaveFocus())
    expect(screen.queryByText("每日深度阅读")).not.toBeInTheDocument()
  })

  test("keeps external tool links available in the row menu", async () => {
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

    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: /更多操作/ }))
    const linkEl = screen.getByRole("menuitem", { name: "Selah Bible" })
    expect(linkEl).toBeInTheDocument()
    expect(linkEl).toHaveAttribute(
      "href",
      "https://www.readselah.org/workspace"
    )
    expect(linkEl).toHaveAttribute("target", "_blank")
    expect(linkEl).toHaveAttribute("rel", "noopener noreferrer")
  })
})
