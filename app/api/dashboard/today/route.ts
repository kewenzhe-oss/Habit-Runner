import { NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"

import { getTodayDashboardData } from "@/lib/api/checkin"
import { getUserTimeZone, getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { createServerTiming } from "@/lib/server-timing"
import { calendarDateSchema } from "@/lib/validations/common"

export async function GET(req: Request) {
  try {
    const timing = createServerTiming()
    const session = await timing.measure("auth", () =>
      getServerSession(authOptions)
    )
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const rawDate = searchParams.get("date")
    if (rawDate !== null) {
      const parsedDate = calendarDateSchema.safeParse(rawDate)
      if (!parsedDate.success) {
        return NextResponse.json(
          { error: "Invalid date parameter" },
          { status: 400 }
        )
      }
    }

    const timeZone = await getUserTimeZone(session.user.id)
    const date =
      rawDate || (await getUserToday(session.user.id, new Date(), timeZone))

    const dashboard = await timing.measure("dashboard", () =>
      getTodayDashboardData(session.user.id, date, timeZone)
    )
    return NextResponse.json(dashboard, {
      status: 200,
      headers: {
        "Server-Timing": timing.header(),
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("GET /api/dashboard/today error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
