import type { TodayItemDTO } from "@/types"
import { act, fireEvent, render, screen } from "@testing-library/react"

import { HabitList } from "@/components/dashboard/habit-list"
import { QuickAddContext } from "@/components/dashboard/quick-add-provider"
import { TodayCompassCard } from "@/components/dashboard/today-compass-card"

const mockDismissToast = jest.fn()

jest.mock("@/components/ui/use-toast", () => {
  const actual = jest.requireActual("@/components/ui/use-toast")
  return {
    ...actual,
    dismissToast: (...args: unknown[]) => mockDismissToast(...args),
  }
})

const todo: TodayItemDTO = {
  id: "todo",
  title: "Test task",
  type: "TODO",
  layer: "LIFE",
  priority: "NORMAL",
  status: "ACTIVE",
  sortOrder: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-20T10:00:00.000Z",
  actionPresets: [],
  toolLinks: [],
  actionStreak: 0,
  rhythmStreak: 0,
}

afterEach(() => {
  jest.restoreAllMocks()
  mockDismissToast.mockReset()
})

it("completes a task immediately without fetching the dashboard or categories again", async () => {
  let resolve!: (response: unknown) => void
  global.fetch = jest.fn(
    () =>
      new Promise((yes) => {
        resolve = yes
      })
  ) as jest.Mock
  render(
    <HabitList
      initialItems={[todo]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
    />
  )
  fireEvent.click(screen.getByRole("button", { name: "完成“Test task”" }))
  expect(screen.getByText(todo.title)).toBeInTheDocument()
  expect(
    screen.getByRole("button", { name: "将“Test task”恢复为进行中" })
  ).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: /最近已办结/ })).toBeNull()
  await act(async () => {
    resolve({
      ok: true,
      json: async () => ({
        status: "COMPLETED",
        todayCheckIn: { id: "saved", status: "COMPLETED" },
      }),
    })
  })
  expect(screen.getByRole("heading", { name: /待办任务/ })).toHaveTextContent(
    "(1)"
  )
  expect(global.fetch).toHaveBeenCalledTimes(1)
  expect(global.fetch).toHaveBeenCalledWith(
    "/api/items/todo/todo-status",
    expect.objectContaining({
      body: expect.stringMatching(
        /"status":"COMPLETED".*"date":"2026-10-20".*"locale":"zh"/
      ),
      headers: expect.objectContaining({
        "Idempotency-Key": expect.stringMatching(/^[\w-]{16,128}$/),
      }),
    })
  )
})

it("restores a task when saving fails", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false })
  render(
    <HabitList
      initialItems={[todo]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
    />
  )
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "完成“Test task”" }))
  })
  expect(screen.getByRole("button", { name: "完成“Test task”" })).toBeEnabled()
})

it("clears transient feedback before opening a record sheet", () => {
  const measuredHabit: TodayItemDTO = {
    ...todo,
    id: "measured",
    title: "阅读",
    type: "HABIT",
    unitType: "COUNT",
    targetAmount: 5,
    unitLabel: "页",
  }

  render(
    <HabitList
      initialItems={[measuredHabit]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
    />
  )

  fireEvent.click(screen.getByRole("button", { name: "记录“阅读”" }))
  expect(mockDismissToast).toHaveBeenCalledTimes(1)
})

it("changes energy and filtering together before the request finishes, and rolls both back", async () => {
  let resolve!: (response: unknown) => void
  global.fetch = jest.fn(
    () =>
      new Promise((yes) => {
        resolve = yes
      })
  ) as jest.Mock
  render(
    <HabitList
      initialItems={[todo]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
    />
  )
  fireEvent.click(screen.getByRole("button", { name: "今日精力：日常" }))
  fireEvent.click(screen.getByRole("button", { name: "微行动" }))
  expect(screen.getByRole("button", { name: "微行动" })).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  expect(screen.queryByText(todo.title)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "显示全部" }))
  expect(screen.getByText(todo.title)).toBeInTheDocument()
  await act(async () => {
    resolve({ ok: false })
  })
  expect(screen.getByRole("button", { name: "日常" })).toHaveAttribute(
    "aria-pressed",
    "true"
  )
  expect(screen.getByText(todo.title)).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledTimes(1)
})

it("syncs refreshed items and uses the dashboard calendar date", () => {
  const { rerender } = render(
    <HabitList initialItems={[]} dailyEnergy="NORMAL" dateStr="2026-10-20" />
  )
  rerender(
    <HabitList
      initialItems={[todo]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
    />
  )
  expect(screen.getByText(todo.title)).toBeInTheDocument()
  expect(screen.getByText(/10月20日/)).toBeInTheDocument()
})

it("saves energy without a second network request", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true })
  const onChange = jest.fn()
  render(
    <TodayCompassCard
      items={[]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
      onEnergyChange={onChange}
    />
  )
  fireEvent.click(screen.getByRole("button", { name: "今日精力：日常" }))
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "微行动" }))
  })
  expect(onChange).toHaveBeenCalledWith("LOW")
  expect(global.fetch).toHaveBeenCalledTimes(1)
})

it("keeps a recurring todo completed for today when its server status remains active", async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      status: "ACTIVE",
      todayCheckIn: { id: "saved", status: "COMPLETED" },
    }),
  })
  render(
    <HabitList
      initialItems={[{ ...todo, todoRecurrence: "WEEKLY" }]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
    />
  )
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "完成“Test task”" }))
  })
  expect(screen.getByText(todo.title)).toBeInTheDocument()
  expect(
    screen.getByRole("button", { name: "将“Test task”恢复为进行中" })
  ).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: /最近已办结/ })).toBeNull()
})

it("keeps NORMAL-priority habits visible with micro-action copy in LOW energy when no HIGH habits exist", () => {
  const normalHabit: TodayItemDTO = {
    id: "h-normal",
    title: "每日阅读",
    type: "HABIT",
    layer: "SIGNAL",
    priority: "NORMAL",
    status: "ACTIVE",
    sortOrder: 0,
    createdAt: "2026-10-01T00:00:00.000Z",
    actionPresets: [
      {
        id: "p-low",
        itemId: "h-normal",
        energyLevel: "LOW",
        actionText: "读 1 页即可",
        description: null,
      },
    ],
    toolLinks: [],
    actionStreak: 2,
    rhythmStreak: 2,
  }

  render(
    <HabitList
      initialItems={[normalHabit, todo]}
      dailyEnergy="LOW"
      dateStr="2026-10-20"
    />
  )

  expect(screen.getByText("每日阅读")).toBeInTheDocument()
  expect(screen.getByText(/读 1 页即可/)).toBeInTheDocument()
  expect(screen.queryByText(todo.title)).not.toBeInTheDocument()
})

it("announces both category-hidden and energy-hidden items without a negative count", () => {
  const studyHabit: TodayItemDTO = {
    id: "study-habit",
    title: "每日阅读",
    type: "HABIT",
    layer: "SIGNAL",
    customCategory: "学习与输入",
    priority: "NORMAL",
    status: "ACTIVE",
    sortOrder: 0,
    createdAt: "2026-10-01T00:00:00.000Z",
    actionPresets: [],
    toolLinks: [],
    actionStreak: 1,
    rhythmStreak: 1,
  }
  const healthHabit: TodayItemDTO = {
    ...studyHabit,
    id: "health-habit",
    title: "散步",
    customCategory: "身体健康",
  }

  render(
    <HabitList
      initialItems={[studyHabit, healthHabit, todo]}
      initialCategories={[
        { id: "study", name: "学习与输入" },
        { id: "health", name: "身体健康" },
      ]}
      dailyEnergy="NORMAL"
      dateStr="2026-10-20"
    />
  )

  fireEvent.click(screen.getByRole("button", { name: "筛选" }))
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument()
  const allCategories = screen.getByRole("menuitemradio", { name: "全部分类" })
  const studyCategory = screen.getByRole("menuitemradio", {
    name: "学习与输入",
  })
  expect(allCategories).toBeChecked()
  expect(allCategories).toHaveFocus()

  fireEvent.keyDown(allCategories, { key: "ArrowDown" })
  expect(studyCategory).toHaveFocus()
  expect(allCategories).toBeChecked()
  expect(
    screen.getByRole("menuitemradio", { name: "全部分类" })
  ).toBeInTheDocument()

  fireEvent.click(studyCategory)

  expect(screen.getByRole("status")).toHaveTextContent(
    "分类“学习与输入”：当前显示 1 项；另有 2 项已收起。"
  )
})

it("jumps only on request to the first visible unrecorded routine", () => {
  const reading: TodayItemDTO = {
    ...todo,
    id: "reading",
    type: "HABIT",
    unitType: "BINARY",
    title: "阅读",
  }
  render(
    <HabitList
      initialItems={[
        {
          ...reading,
          id: "completed",
          sortOrder: 0,
          title: "散步",
          todayCheckIn: {
            id: "saved",
            status: "COMPLETED",
            actualEnergy: "NORMAL",
          },
        },
        { ...reading, sortOrder: 1 },
      ]}
      dateStr="2026-10-20"
    />
  )

  const next = screen.getByRole("button", { name: /一键完成“阅读”/ })
  const row = next.closest("article")!
  row.scrollIntoView = jest.fn()
  fireEvent.click(screen.getByRole("button", { name: /前往下一项未记录日常/ }))

  expect(next).toHaveFocus()
  expect(row.scrollIntoView).toHaveBeenCalledWith({ block: "center" })
  expect(screen.getByText("散步").closest("article")?.nextElementSibling).toBe(
    row
  )
})

it("counts only the routines that expand in low energy mode", () => {
  const high: TodayItemDTO = {
    ...todo,
    id: "high",
    type: "HABIT",
    title: "今日要做",
    priority: "HIGH",
  }
  render(
    <HabitList
      initialItems={[
        high,
        { ...high, id: "normal", title: "今日可做", priority: "NORMAL" },
        {
          ...high,
          id: "off-schedule",
          title: "明日才做",
          priority: "NORMAL",
          isScheduledToday: false,
        },
      ]}
      dailyEnergy="LOW"
      dateStr="2026-10-20"
    />
  )

  expect(screen.getByRole("status")).toHaveTextContent("另有 1 项已收起")
  fireEvent.click(screen.getByRole("button", { name: "显示全部" }))
  expect(screen.getByText("今日可做")).toBeVisible()
  expect(screen.queryByText("明日才做")).not.toBeInTheDocument()
  expect(screen.getByRole("status")).toHaveTextContent("另有 0 项已收起")
})

it("opens the shared quick-add sheet from the empty dashboard", () => {
  const openQuickAdd = jest.fn()
  render(
    <QuickAddContext.Provider value={openQuickAdd}>
      <HabitList initialItems={[]} dateStr="2026-10-20" />
    </QuickAddContext.Provider>
  )

  const button = screen.getByRole("button", { name: "新增事项" })
  fireEvent.click(button)
  expect(openQuickAdd).toHaveBeenCalledWith(button)
})
