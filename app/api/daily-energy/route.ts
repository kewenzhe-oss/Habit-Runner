import { NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { setDailyEnergy } from "@/lib/api/checkin"
import {
  assertDateNotInFuture,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { getUserTimeZone, getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { db } from "@/lib/db"
import { dailyEnergySchema } from "@/lib/validations/checkin"
import { calendarDateSchema } from "@/lib/validations/common"

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const date = searchParams.get("date")

    if (!date) {
      return NextResponse.json(
        { error: "Date parameter required" },
        { status: 400 }
      )
    }

    const parsedDate = calendarDateSchema.safeParse(date)
    if (!parsedDate.success) {
      return NextResponse.json(
        { error: "Invalid date parameter" },
        { status: 400 }
      )
    }

    const dailyEnergy = await db.dailyEnergyState.findUnique({
      where: {
        userId_date: {
          userId: session.user.id,
          date: parsedDate.data,
        },
      },
    })

    return NextResponse.json(dailyEnergy, {
      headers: { "Cache-Control": "private, no-store" },
    })
  } catch (error) {
    console.error("GET /api/daily-energy error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const json = await readJsonRequest(req)
    const body = dailyEnergySchema.parse(json)
    const timeZone = await getUserTimeZone(session.user.id)
    const today = await getUserToday(session.user.id, new Date(), timeZone)
    assertDateNotInFuture(body.date, today)

    const updated = await setDailyEnergy(
      session.user.id,
      body.date,
      body.energyLevel,
      body.note
    )

    return NextResponse.json(updated)
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return NextResponse.json(error.issues, { status: 422 })
    }
    console.error("PUT /api/daily-energy error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
