import * as React from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import { QuickAddHabitModal } from "@/components/dashboard/quick-add-habit-modal"

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href, onClick }: any) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}))

function openQuickAdd() {
  render(
    <QuickAddHabitModal
      isAuthenticated={false}
      onSuccess={jest.fn()}
      trigger={<button type="button">新增</button>}
    />
  )
  fireEvent.click(screen.getByRole("button", { name: "新增" }))
}

function QuickAddFocusHarness() {
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef<HTMLButtonElement>(null)

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setOpen(true)}>
        開啟快速新增
      </button>
      <QuickAddHabitModal
        open={open}
        onOpenChange={setOpen}
        getReturnFocus={() => triggerRef.current}
        isAuthenticated={false}
        onSuccess={jest.fn()}
      />
    </>
  )
}

describe("quick add usability", () => {
  beforeEach(() => {
    global.fetch = jest.fn(() => new Promise(() => {})) as jest.Mock
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it("announces the selected item type and unit", () => {
    openQuickAdd()
    expect(screen.getByRole("button", { name: "正向习惯" })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    fireEvent.click(screen.getByRole("button", { name: "戒除行为" }))
    expect(screen.getByRole("button", { name: "戒除行为" })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    expect(screen.getByRole("button", { name: "正向习惯" })).toHaveAttribute(
      "aria-pressed",
      "false"
    )
    fireEvent.click(screen.getByRole("button", { name: "正向习惯" }))
    fireEvent.click(screen.getByRole("button", { name: /按数量/ }))
    expect(screen.getByRole("button", { name: /按数量/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    expect(screen.getByRole("group", { name: "类型" })).toBeInTheDocument()
    expect(screen.getByRole("group", { name: "如何记录" })).toBeInTheDocument()
    expect(
      screen.getByRole("group", { name: "多久做一次" })
    ).toBeInTheDocument()
    expect(
      Array.from(document.querySelectorAll("label:not([for])")).filter(
        (label) => !label.querySelector("input,select,textarea")
      )
    ).toHaveLength(0)
  })

  it("puts the title before the optional item type", () => {
    openQuickAdd()
    const title = screen.getByLabelText("习惯名称 *")
    const type = screen.getByRole("group", { name: "类型" })

    expect(
      title.compareDocumentPosition(type) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it("labels the primary action for the selected item type", () => {
    render(
      <QuickAddHabitModal
        open
        onOpenChange={jest.fn()}
        isAuthenticated
        onSuccess={jest.fn()}
      />
    )

    expect(screen.getByRole("button", { name: "添加习惯" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "待办任务" }))
    expect(screen.getByRole("button", { name: "添加任务" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "待办任务" })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
  })

  it("allows the target to be cleared before entering a new value", () => {
    openQuickAdd()
    const target = screen.getByLabelText("目标量 *")
    fireEvent.change(target, { target: { value: "" } })
    expect(target).toHaveValue(null)
    fireEvent.change(target, { target: { value: "2222" } })
    expect(target).toHaveValue(2222)
  })

  it("uses the local calendar day for due date shortcuts", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-29T03:30:00Z"))
    const localDate = new Date()
    const expected = [
      localDate.getFullYear(),
      String(localDate.getMonth() + 1).padStart(2, "0"),
      String(localDate.getDate()).padStart(2, "0"),
    ].join("-")
    openQuickAdd()
    fireEvent.click(screen.getByRole("button", { name: "待办任务" }))
    fireEvent.click(screen.getByRole("button", { name: /今天截止/ }))
    expect(screen.getByLabelText("截止日期")).toHaveValue(expected)
  })

  it("carries entered data to full settings without saving it", () => {
    sessionStorage.clear()
    openQuickAdd()
    fireEvent.change(screen.getByLabelText("习惯名称 *"), {
      target: { value: "阅读" },
    })
    fireEvent.click(screen.getByText("更多选项"))
    fireEvent.click(screen.getByRole("link", { name: /打开完整编辑器/ }))
    const draft = JSON.parse(
      sessionStorage.getItem("quick_add_transfer_draft") || "null"
    )
    expect(draft.payload).toMatchObject({ title: "阅读", type: "HABIT" })
    expect(global.fetch).toHaveBeenCalledTimes(1) // categories only
  })

  it("returns focus to an external trigger when dismissed with Escape", async () => {
    const user = userEvent.setup()
    render(<QuickAddFocusHarness />)

    const trigger = screen.getByRole("button", { name: "開啟快速新增" })
    await user.click(trigger)
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    await user.keyboard("{Escape}")

    await waitFor(() => expect(trigger).toHaveFocus())
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("starts with the title field focused and restores focus without scrolling", async () => {
    const user = userEvent.setup()
    const focusSpy = jest.spyOn(HTMLElement.prototype, "focus")
    render(<QuickAddFocusHarness />)

    const trigger = screen.getByRole("button", { name: "開啟快速新增" })
    await user.click(trigger)

    const title = screen.getByLabelText("习惯名称 *")
    await waitFor(() => expect(title).toHaveFocus())
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })

    await user.keyboard("{Escape}")
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(focusSpy).toHaveBeenLastCalledWith({ preventScroll: true })
  })

  it("uses localized validation instead of native required-field blocking", () => {
    openQuickAdd()
    const form = screen
      .getByRole("button", { name: /登录并保存/ })
      .closest("form")
    const title = screen.getByLabelText("习惯名称 *")

    expect(form).toHaveAttribute("novalidate")
    expect(form).toHaveAttribute("autocomplete", "off")
    expect(title).toHaveAttribute("name", "quick-item-title")
    expect(title).toHaveAttribute("autocomplete", "off")
  })

  it("keeps the draft when the user cancels", async () => {
    const user = userEvent.setup()
    openQuickAdd()
    const title = screen.getByLabelText("习惯名称 *")
    await user.type(title, "取消前的草稿")
    await user.click(screen.getByRole("button", { name: "取消" }))
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    )

    await user.click(screen.getByRole("button", { name: "新增" }))
    expect(await screen.findByLabelText("习惯名称 *")).toHaveValue(
      "取消前的草稿"
    )
  })

  it("clears stale validation feedback when the draft is reopened", async () => {
    const user = userEvent.setup()
    openQuickAdd()

    await user.click(screen.getByRole("button", { name: /登录并保存/ }))
    expect(screen.getByRole("alert")).toHaveTextContent("请填写事项名称")

    await user.click(screen.getByRole("button", { name: "取消" }))
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    )

    await user.click(screen.getByRole("button", { name: "新增" }))
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("stays open while an authenticated save is pending", async () => {
    const user = userEvent.setup()
    const onOpenChange = jest.fn()
    let finishSave!: (response: {
      ok: boolean
      status: number
      json: () => Promise<unknown>
    }) => void
    global.fetch = jest.fn((url: RequestInfo | URL) => {
      if (url === "/api/categories") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [],
        })
      }
      return new Promise((resolve) => {
        finishSave = resolve
      })
    }) as jest.Mock
    render(
      <QuickAddHabitModal
        open
        onOpenChange={onOpenChange}
        isAuthenticated
        onSuccess={jest.fn()}
      />
    )

    await user.type(screen.getByLabelText("习惯名称 *"), "晚间拉伸")
    await user.click(screen.getByRole("button", { name: "添加习惯" }))

    const close = screen.getByRole("button", { name: "关闭" })
    await waitFor(() => expect(close).toBeDisabled())
    await user.keyboard("{Escape}")

    expect(onOpenChange).not.toHaveBeenCalledWith(false)
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    await act(async () => {
      finishSave({
        ok: true,
        status: 201,
        json: async () => ({}),
      })
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
