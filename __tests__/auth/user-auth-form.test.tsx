import { fireEvent, render, screen } from "@testing-library/react"
import { signIn } from "next-auth/react"

import { UserAuthForm } from "@/components/user/user-auth-form"

jest.mock("next-auth/react", () => ({
  signIn: jest.fn(),
}))

describe("UserAuthForm", () => {
  it("uses the configured demo credentials", () => {
    render(
      <UserAuthForm
        demoEnabled
        demoEmail="review@example.com"
        demoName="Review Runner"
        callbackUrl="/insights"
      />
    )

    fireEvent.click(
      screen.getByRole("button", { name: "Use Local Demo Account" })
    )

    expect(signIn).toHaveBeenCalledWith("credentials", {
      email: "review@example.com",
      name: "Review Runner",
      callbackUrl: "/insights",
    })
  })
})
