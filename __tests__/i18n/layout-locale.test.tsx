import { act, render, screen, waitFor } from "@testing-library/react"

import { getDictionary, I18nProvider, useI18n } from "@/lib/i18n"
import { SkipToContentLink } from "@/components/layout/skip-to-content-link"
import { ModeToggle } from "@/components/mode-toggle"

jest.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "light",
    setTheme: jest.fn(),
    resolvedTheme: "light",
  }),
}))

describe("layout locale boundaries", () => {
  it("keeps an explicitly English theme control English inside a Chinese app", async () => {
    const en = getDictionary("en")
    const zh = getDictionary("zh")

    render(
      <I18nProvider initialLocale="zh">
        <ModeToggle locale="en" />
      </I18nProvider>
    )

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: en.nav.actions.switchToDark })
      ).toBeInTheDocument()
    })
    expect(
      screen.queryByRole("button", { name: zh.nav.actions.switchToDark })
    ).not.toBeInTheDocument()
  })

  it("renders locale-specific skip links targeting the focusable main region", () => {
    const { rerender } = render(<SkipToContentLink locale="en" />)

    expect(
      screen.getByRole("link", {
        name: getDictionary("en").nav.actions.skipToContent,
      })
    ).toHaveAttribute("href", "#main-content")

    rerender(<SkipToContentLink locale="zh" />)

    expect(
      screen.getByRole("link", {
        name: getDictionary("zh").nav.actions.skipToContent,
      })
    ).toHaveAttribute("href", "#main-content")
  })

  it("updates the app skip link when the shared locale changes", () => {
    function LocaleSwitcher() {
      const { setLocale } = useI18n()
      return (
        <button type="button" onClick={() => setLocale("en")}>
          Set English
        </button>
      )
    }

    render(
      <I18nProvider initialLocale="zh">
        <SkipToContentLink />
        <LocaleSwitcher />
      </I18nProvider>
    )

    expect(
      screen.getByRole("link", {
        name: getDictionary("zh").nav.actions.skipToContent,
      })
    ).toBeInTheDocument()

    act(() => screen.getByRole("button", { name: "Set English" }).click())

    expect(
      screen.getByRole("link", {
        name: getDictionary("en").nav.actions.skipToContent,
      })
    ).toBeInTheDocument()
  })
})
