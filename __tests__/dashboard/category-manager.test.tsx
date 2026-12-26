import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { CategoryManagerModal } from "@/components/dashboard/category-manager-modal"

afterEach(() => {
  jest.restoreAllMocks()
})

it("cannot bypass the pending close guard with the Done button", async () => {
  global.fetch = jest.fn(() => new Promise<Response>(() => {})) as jest.Mock
  const onOpenChange = jest.fn()

  render(
    <CategoryManagerModal
      open
      onOpenChange={onOpenChange}
      categories={[]}
      onRefresh={jest.fn()}
    />
  )

  fireEvent.change(screen.getByPlaceholderText("新分类名称..."), {
    target: { value: "健康" },
  })
  fireEvent.click(screen.getByRole("button", { name: "添加" }))

  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1))
  expect(screen.getByRole("button", { name: "完成" })).toBeDisabled()
  fireEvent.click(screen.getByRole("button", { name: "完成" }))
  expect(onOpenChange).not.toHaveBeenCalledWith(false)
})
