import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { recordQuitStatus } from "@/lib/api/checkin"
import {
  assertDateNotInFuture,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { createServerTiming } from "@/lib/server-timing"
import { quitStatusSchema } from "@/lib/validations/checkin"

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
    const body = quitStatusSchema.parse(json)

    const today = await timing.measure("user_date", () =>
      getUserToday(session.user.id)
    )
    const date = body.date || today
    assertDateNotInFuture(date, today)
    const checkIn = await timing.measure("save_and_streaks", () =>
      recordQuitStatus(session.user.id, itemId, date, body.status, body.notes)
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
    if (error.message === "Item type does not support quit-habit check-ins") {
      return new Response("Invalid item type", { status: 409 })
    }
    return new Response("Internal Server Error", { status: 500 })
  }
}
