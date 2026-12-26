import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { recordQuitStatus } from "@/lib/api/checkin"
import { CheckInMutationConflictError } from "@/lib/api/checkin-error"
import {
  assertDateNotInFuture,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { getUserTimeZone, getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { createServerTiming } from "@/lib/server-timing"
import {
  checkInMutationIdSchema,
  quitStatusSchema,
} from "@/lib/validations/checkin"

interface RouteProps {
  params: Promise<{ itemId: string }>
}

function conflictResponse(error: unknown) {
  if (error instanceof CheckInMutationConflictError) {
    return new Response(
      JSON.stringify({ code: error.code, message: error.message }),
      {
        status: 409,
        headers: { "Content-Type": "application/json" },
      }
    )
  }
  return new Response(
    JSON.stringify({
      code: "ITEM_NOT_EDITABLE",
      message: "This item cannot record a quit-habit check-in",
    }),
    {
      status: 409,
      headers: { "Content-Type": "application/json" },
    }
  )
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
    const rawMutationId = req.headers.get("Idempotency-Key")
    const mutationId = rawMutationId
      ? checkInMutationIdSchema.parse(rawMutationId)
      : undefined

    const timeZone = await timing.measure("user_timezone", () =>
      getUserTimeZone(session.user.id)
    )
    const today = await timing.measure("user_date", () =>
      getUserToday(session.user.id, new Date(), timeZone)
    )
    const date = body.date || today
    assertDateNotInFuture(date, today)
    if (date !== today) {
      throw new CheckInMutationConflictError(
        "The dashboard date changed before this request completed",
        "DATE_CHANGED"
      )
    }
    const checkIn = await timing.measure("save_and_streaks", () =>
      recordQuitStatus(session.user.id, itemId, date, body.status, body.notes, {
        timeZone,
        streakAsOfDate: today,
        mutationId,
        expectedCheckInId: body.expectedCheckInId,
        expectedVersion: body.expectedVersion,
        expectedUpdatedAt: body.expectedUpdatedAt,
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
  } catch (error: unknown) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return new Response(JSON.stringify(error.issues), { status: 422 })
    }
    if (error instanceof CheckInMutationConflictError) {
      return conflictResponse(error)
    }
    if (!(error instanceof Error)) {
      return new Response("Internal Server Error", { status: 500 })
    }
    if (error.message === "Item not found or unauthorized") {
      return new Response("Forbidden", { status: 403 })
    }
    if (
      error.message === "Item type does not support quit-habit check-ins" ||
      error.message === "Archived items cannot record check-ins"
    ) {
      return conflictResponse(error)
    }
    if (error.message === "Check-in date cannot be before item creation") {
      return new Response(
        JSON.stringify([{ path: ["date"], message: error.message }]),
        {
          status: 422,
          headers: { "Content-Type": "application/json" },
        }
      )
    }
    return new Response("Internal Server Error", { status: 500 })
  }
}
