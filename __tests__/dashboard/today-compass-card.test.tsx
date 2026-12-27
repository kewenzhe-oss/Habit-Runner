import { TodayItemDTO } from "@/types"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { DailyFuel } from "@/components/dashboard/daily-fuel"
import { TodayCompassCard } from "@/components/dashboard/today-compass-card"

describe("TodayCompassCard", () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  const mockHabit1: TodayItemDTO = {
    priority: "NORMAL",
    sortOrder: 0,
    createdAt: "2026-08-01T00:00:00.000Z",
    id: "h_1",
    title: "每天晨跑 20 分钟",
    type: "HABIT",
    layer: "BODY",
    status: "ACTIVE",
    actionStreak: 5,
    rhythmStreak: 5,
    actionPresets: [],
    toolLinks: [],
    todayCheckIn: null,
  }

  const mockHabit2: TodayItemDTO = {
    priority: "NORMAL",
    sortOrder: 0,
    createdAt: "2026-08-01T00:00:00.000Z",
    id: "h_2",
    title: "深度阅读 15 分钟",
    type: "HABIT",
    layer: "SIGNAL",
    status: "ACTIVE",
    actionStreak: 3,
    rhythmStreak: 3,
    actionPresets: [],
    toolLinks: [],
    todayCheckIn: {
      id: "c_2",
      status: "COMPLETED",
      actualEnergy: "NORMAL",
    },
  }

  const mockTodo: TodayItemDTO = {
    priority: "NORMAL",
    sortOrder: 0,
    createdAt: "2026-08-01T00:00:00.000Z",
    id: "t_1",
    title: "修水管",
    type: "TODO",
    layer: "LIFE",
    status: "ACTIVE",
    actionStreak: 0,
    rhythmStreak: 0,
    actionPresets: [],
    toolLinks: [],
  }

  test("renders IN_PROGRESS state with Today header, weekly strip, and streak", () => {
    render(
      <TodayCompassCard
        items={[mockHabit1, mockHabit2, mockTodo]}
        dailyEnergy="NORMAL"
        dateStr="2026-08-28"
        streakBeforeToday={12}
      />
    )

    expect(screen.getByRole("heading", { name: "今日" })).toBeInTheDocument()
    expect(screen.getByText(/已记录 1\/2/)).toBeInTheDocument()
    expect(screen.getByRole("img", { name: /连续 12 天/ })).toHaveAttribute(
      "data-days",
      "12"
    )
    expect(screen.getByRole("img", { name: /本周进度/ })).toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.queryByText("每天晨跑 20 分钟")).not.toBeInTheDocument()
  })

  test("updates the heading and streak in place on the final check-in", () => {
    const completedHabit1 = {
      ...mockHabit1,
      todayCheckIn: {
        id: "c_1",
        status: "COMPLETED" as const,
        actualEnergy: "HIGH" as const,
      },
    }

    const { rerender } = render(
      <TodayCompassCard
        items={[mockHabit1, mockHabit2]}
        dailyEnergy="HIGH"
        dateStr="2026-08-28"
        streakBeforeToday={12}
      />
    )
    const heading = screen.getByRole("heading", { name: "今日" })
    const streak = screen.getByRole("img", { name: /连续 12 天/ })
    rerender(
      <TodayCompassCard
        items={[completedHabit1, mockHabit2]}
        dailyEnergy="HIGH"
        dateStr="2026-08-28"
        streakBeforeToday={12}
      />
    )

    expect(screen.getByRole("heading", { name: "全部完成" })).toBe(heading)
    expect(screen.getByText(/已记录 2\/2/)).toBeInTheDocument()
    expect(streak).toHaveAttribute("data-days", "13")
  })

  test("fills the flame immediately and increments the streak after saving", () => {
    const completedHabit1 = {
      ...mockHabit1,
      todayCheckIn: {
        id: "c_1",
        status: "COMPLETED" as const,
        actualEnergy: "NORMAL" as const,
      },
    }
    const props = {
      items: [completedHabit1, mockHabit2],
      dateStr: "2026-08-28",
      streakBeforeToday: 12,
    }
    const { container, rerender } = render(
      <TodayCompassCard
        {...props}
        items={[
          {
            ...completedHabit1,
            todayCheckIn: {
              ...completedHabit1.todayCheckIn,
              id: "pending-h_1",
            },
          },
          mockHabit2,
        ]}
      />
    )
    const flame = container.querySelector("[data-streak-flame]")
    expect(flame).toHaveAttribute("data-fill", "1")
    expect(flame).toHaveAttribute("data-days", "12")
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "2"
    )

    expect(screen.getByRole("heading", { name: "今日" })).toBeInTheDocument()

    rerender(<TodayCompassCard {...props} />)
    expect(flame).toHaveAttribute("data-ignited")
    expect(
      screen.getByRole("heading", { name: "全部完成" })
    ).toBeInTheDocument()
    expect(flame).toHaveAttribute("data-days", "13")
  })

  test("counts a lapsed quit habit as recorded without calling it completed", () => {
    const lapsedHabit: TodayItemDTO = {
      ...mockHabit1,
      type: "QUIT_HABIT",
      todayCheckIn: { id: "lapse", status: "LAPSED", actualEnergy: null },
    }
    const habitOther: TodayItemDTO = {
      ...mockHabit1,
      id: "h_other",
    }
    const { rerender } = render(
      <TodayCompassCard
        items={[lapsedHabit, habitOther]}
        dailyEnergy="NORMAL"
        dateStr="2026-08-28"
      />
    )
    expect(screen.getByText(/已记录 1\/2/)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "今日" })).toBeInTheDocument()
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1"
    )

    rerender(
      <TodayCompassCard
        items={[lapsedHabit]}
        dailyEnergy="NORMAL"
        dateStr="2026-08-28"
      />
    )
    expect(
      screen.getByRole("heading", { name: "已全部记录" })
    ).toBeInTheDocument()
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "1"
    )
    expect(screen.getByRole("img", { name: /连续 0 天/ })).toBeInTheDocument()
  })

  test("renders REST state when daily energy is set to REST", () => {
    render(
      <TodayCompassCard
        items={[mockHabit1, mockHabit2]}
        dailyEnergy="REST"
        dateStr="2026-08-28"
        streakBeforeToday={12}
      />
    )

    expect(
      screen.getByRole("heading", { name: "主动休整" })
    ).toBeInTheDocument()
    expect(screen.getByRole("img", { name: /连续 12 天/ })).toBeInTheDocument()
  })

  test("describes previous, current, and upcoming days to screen readers", () => {
    render(
      <TodayCompassCard
        items={[
          {
            ...mockHabit2,
            recent7Days: [{ date: "2026-08-27", status: "REST" }],
            todayCheckIn: {
              id: "c_2",
              status: "COMPLETED",
              actualEnergy: "LOW",
            },
          },
        ]}
        dailyEnergy="NORMAL"
        dateStr="2026-08-28"
      />
    )

    expect(screen.getByRole("img", { name: /本周进度/ })).toHaveAccessibleName(
      /8月27日.*休整 1 项.*8月28日.*微行动 1 项.*8月29日.*尚未到来/
    )
  })

  test("shows Daily Fuel quote immediately and supports copy and shuffle", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    const user = userEvent.setup({ writeToClipboard: false })
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    })
    const { container } = render(<DailyFuel />)

    expect(screen.getByText("前行动力")).toBeInTheDocument()
    const blockquote = container.querySelector("blockquote")
    expect(blockquote).toBeInTheDocument()
    expect(blockquote?.textContent).toBeTruthy()
    expect(blockquote).toBeVisible()
    expect(blockquote?.textContent).toMatch(/[\u4e00-\u9fff]/)

    const copyButton = screen.getByRole("button", { name: /复制金句/i })
    await user.click(copyButton)
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^".+" — .+$/))

    const shuffleButton = screen.getByRole("button", { name: /换一句/i })
    await user.click(shuffleButton)
    expect(shuffleButton.querySelector("svg")).toHaveClass("rotate-180")
    expect(container.querySelector("blockquote")).toBeVisible()
  })
})
