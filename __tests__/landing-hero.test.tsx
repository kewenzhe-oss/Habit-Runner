import { render, screen } from "@testing-library/react"

import Navbar from "@/components/layout/navbar"
import HeroHeader from "@/components/pages/hero"

jest.mock("@/components/layout/navigation-pending", () => ({
  NavigationPending: ({ children }: { children?: React.ReactNode }) => (
    <>{children ?? null}</>
  ),
}))

describe("landing hero CTA", () => {
  it("shows one action and sends signed-out users through the shared sign-in flow", () => {
    render(<HeroHeader isAuthenticated={false} />)

    const links = screen.getAllByRole("link", { name: /进入我的行动/ })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute("href", "/signin?redirect=%2Fdashboard")
    expect(screen.queryByText("登录账户")).not.toBeInTheDocument()
  })

  it("sends signed-in users directly to the dashboard", () => {
    render(<HeroHeader isAuthenticated />)

    expect(screen.getByRole("link", { name: /进入我的行动/ })).toHaveAttribute(
      "href",
      "/dashboard"
    )
  })
})

describe("public navbar CTA", () => {
  it("shows only the primary 开始使用 CTA without a duplicate 登录 button when signed out", () => {
    render(
      <Navbar variant="public" isAuthenticated={false} user={{}} locale="zh" />
    )

    const cta = screen.getByRole("link", { name: /开始使用/ })
    expect(cta).toHaveAttribute("href", "/signin?redirect=%2Fdashboard")
    expect(screen.queryByRole("link", { name: "登录" })).not.toBeInTheDocument()
  })

  it("shows 进入看板 when signed in", () => {
    render(
      <Navbar
        variant="public"
        isAuthenticated
        user={{ name: "Runner", email: "runner@example.com" }}
        locale="zh"
      />
    )

    expect(screen.getByRole("link", { name: /进入看板/ })).toHaveAttribute(
      "href",
      "/dashboard"
    )
  })
})
