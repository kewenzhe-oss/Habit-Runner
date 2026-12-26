import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { deleteHabitCheckIn, recordHabitCheckIn } from "@/lib/api/checkin"
import {
  assertDateNotInFuture,
  assertTrustedMutation,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { createServerTiming } from "@/lib/server-timing"
import { checkInCreateSchema } from "@/lib/validations/checkin"
import { calendarDateSchema } from "@/lib/validations/common"

interface RouteProps {
  params: Promise<{ itemId: string }>
}

export async function POST(req: Request, { params }: RouteProps) {
  try {
    const { itemId } = await params
    const timing = createServerTiming()
    const session = await timing.measure("auth", () =>
      getServerSession(authOptions)
    )
    if (!session?.user?.id) {
      return new Response("Unauthorized", { status: 401 })
    }

    const json = await readJsonRequest(req)
    const body = checkInCreateSchema.parse(json)

    const today = await timing.measure("user_date", () =>
      getUserToday(session.user.id)
    )
    const date = body.date || today
    assertDateNotInFuture(date, today)
    const checkIn = await timing.measure("save_and_streaks", () =>
      recordHabitCheckIn(session.user.id, itemId, date, {
        actualAmount: body.actualAmount,
        restReasonTag: body.restReasonTag,
        notes: body.notes,
        nextIntent: body.nextIntent,
      })
    )

    return new Response(JSON.stringify(checkIn), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Server-Timing": timing.header(),
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error: any) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return new Response(JSON.stringify(error.issues), { status: 422 })
    }
    if (error.message === "Item not found or unauthorized") {
      return new Response("Forbidden", { status: 403 })
    }
    if (error.message === "Item type does not support habit check-ins") {
      return new Response("Invalid item type", { status: 409 })
    }
    return new Response("Internal Server Error", { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: RouteProps) {
  try {
    assertTrustedMutation(req)
    const { itemId } = await params
    const timing = createServerTiming()
    const session = await timing.measure("auth", () =>
      getServerSession(authOptions)
    )
    if (!session?.user?.id) {
      return new Response("Unauthorized", { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const rawDate = searchParams.get("date")
    const parsedDate = calendarDateSchema.safeParse(rawDate)
    if (rawDate !== null && !parsedDate.success) {
      return new Response(
        JSON.stringify([{ path: ["date"], message: "Invalid calendar date" }]),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    }

    const today = await timing.measure("user_date", () =>
      getUserToday(session.user.id)
    )
    const date = parsedDate.data || today
    assertDateNotInFuture(date, today)

    const result = await timing.measure("save_and_streaks", () =>
      deleteHabitCheckIn(session.user.id, itemId, date)
    )

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Server-Timing": timing.header(),
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error: any) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error.message === "Item not found or unauthorized") {
      return new Response("Forbidden", { status: 403 })
    }
    if (error.message === "Item type does not support habit check-ins") {
      return new Response("Invalid item type", { status: 409 })
    }
    return new Response("Internal Server Error", { status: 500 })
  }
}
