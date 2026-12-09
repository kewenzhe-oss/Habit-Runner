import { getServerSession } from "next-auth/next"
import { NextResponse } from "next/server"

import { authOptions } from "@/lib/auth"
import { getRandomQuote } from "@/lib/quotes"

export async function GET(req: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const locale = searchParams.get("locale") === "en" ? "en" : "zh"
  const exclude = searchParams.get("exclude") || undefined

  const quote = getRandomQuote(exclude, locale)
  return NextResponse.json(quote, {
    headers: { "Cache-Control": "private, no-store" },
  })
}
