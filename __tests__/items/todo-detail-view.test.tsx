import { ItemDetailDTO } from "@/types"
import { act, fireEvent, render, screen } from "@testing-library/react"

import { getDictionary } from "@/lib/i18n"
import { TodoDetailView } from "@/components/items/todo-detail-view"

jest.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: jest.fn(),
  }),
}))

const mockToast = jest.fn()
jest.mock("@/components/ui/use-toast", () => ({
  toast: (...args: unknown[]) => mockToast(...args),
}))

describe("TodoDetailView", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(new Date("2026-08-28T12:00:00Z"))
  })
  afterEach(() => jest.useRealTimers())
  const dict = getDictionary("zh")
  const mockTodo: ItemDetailDTO = {
    priority: "NORMAL",
    id: "todo_1",
    userId: "user_1",
    sourceId: null,
    categoryId: null,
    title: "缴纳本季度物业费",
    whyPrompt: "避免产生滞纳金",
    type: "TODO",
    layer: "LIFE",
    customCategory: "生活琐事",
    status: "ACTIVE",
    colorCode: "#3B82F6",
    frequencyDays: null,
    targetPerWeek: null,
    unitType: null,
    targetAmount: null,
    unitLabel: null,
    dueDate: "2026-09-01",
    triggerCue: null,
    quitContext: null,
    highRiskWindow: null,
    todoRecurrence: "ONCE",
    sortOrder: 0,
    actionPresets: [],
    toolLinks: [],
    createdAt: new Date("2026-08-20T10:00:00.000Z"),
    updatedAt: new Date("2026-08-20T10:00:00.000Z"),
    archivedAt: null,
    checkIns: [],
  }

  test("renders task title, category, due date and completion button", () => {
    render(<TodoDetailView item={mockTodo} />)

    expect(screen.getByText("缴纳本季度物业费")).toBeInTheDocument()
    expect(screen.getByText("生活琐事")).toBeInTheDocument()
    expect(screen.getByText("待办中")).toBeInTheDocument()
    expect(screen.getByText("标记为已办结")).toBeInTheDocument()
  })

  test("updates the existing completion control before saving and shows no success toast", async () => {
    const originalFetch = global.fetch
    let resolve!: (response: Response) => void
    global.fetch = jest.fn(
      () =>
        new Promise<Response>((yes) => {
          resolve = yes
        })
    )
    try {
      render(<TodoDetailView item={mockTodo} todayStr="2026-08-28" />)
      const control = screen.getByRole("button", { name: "标记为已办结" })
      control.focus()
      fireEvent.click(control)

      expect(control).toHaveTextContent("重新设为待办")
      expect(control).toHaveFocus()
      expect(control).toHaveAttribute("aria-disabled", "true")
      await act(async () => {
        resolve({
          ok: true,
          json: async () => ({ todayCheckIn: { id: "saved" } }),
        } as Response)
      })

      expect(control).toHaveAttribute("aria-disabled", "false")
      expect(mockToast).not.toHaveBeenCalled()
    } finally {
      global.fetch = originalFetch
    }
  })

  test("does not render streak cards or heatmap charts", () => {
    render(<TodoDetailView item={mockTodo} />)

    expect(screen.queryByText(/当前连续/)).toBeNull()
    expect(screen.queryByText(/节律连续/)).toBeNull()
    expect(screen.queryByText(/统计区间/)).toBeNull()
  })

  test("keeps a completed recurring task completed after a fresh render", () => {
    const recurringTodo: ItemDetailDTO = {
      ...mockTodo,
      status: "ACTIVE",
      todoRecurrence: "WEEKLY",
      checkIns: [
        {
          id: "checkin_1",
          userId: "user_1",
          itemId: "todo_1",
          date: "2026-08-27",
          version: 1,
          status: "COMPLETED",
          plannedEnergy: null,
          actualEnergy: "NORMAL",
          actionText: null,
          actualAmount: null,
          completionRate: 100,
          restReasonTag: null,
          notes: null,
          nextIntent: null,
          createdAt: new Date("2026-08-27T12:00:00Z"),
          updatedAt: new Date("2026-08-27T12:00:00Z"),
        },
      ],
    }

    render(<TodoDetailView item={recurringTodo} todayStr="2026-08-28" />)

    expect(screen.getByText("已办结")).toBeInTheDocument()
    expect(screen.getByText("重新设为待办")).toBeInTheDocument()
  })
})
