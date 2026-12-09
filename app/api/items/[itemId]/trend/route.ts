import { getServerSession } from "next-auth/next"
import { NextResponse } from "next/server"

import { getItemTrendData } from "@/lib/api/trends"
import { authOptions } from "@/lib/auth"

interface RouteProps {
  params: Promise<{ itemId: string }>
}

export async function GET(req: Request, { params }: RouteProps) {
  try {
    const { itemId } = await params
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const rangeParam =
      searchParams.get("rangeDays") ?? searchParams.get("range")
    const rangeDays = rangeParam === "90" ? 90 : 30

    const data = await getItemTrendData(itemId, session.user.id, rangeDays)

    if (!data) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 })
    }

    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    })
  } catch (error) {
    console.error("GET /api/items/[itemId]/trend error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
