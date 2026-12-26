import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { deleteHabitCheckIn, recordHabitCheckIn } from "@/lib/api/checkin"
import { CheckInMutationConflictError } from "@/lib/api/checkin-error"
import {
  assertDateNotInFuture,
  assertTrustedMutation,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { getUserTimeZone, getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { createServerTiming } from "@/lib/server-timing"
import {
  checkInCreateSchema,
  checkInIdSchema,
  checkInMutationIdSchema,
  MAX_CHECK_IN_VERSION,
} from "@/lib/validations/checkin"
import { calendarDateSchema } from "@/lib/validations/common"

interface RouteProps {
  params: Promise<{ itemId: string }>
}

function mutationConflictResponse(error: CheckInMutationConflictError) {
  return new Response(
    JSON.stringify({ code: error.code, message: error.message }),
    {
      status: 409,
      headers: { "Content-Type": "application/json" },
    }
  )
}

function itemNotEditableResponse() {
  return new Response(
    JSON.stringify({
      code: "ITEM_NOT_EDITABLE",
      message: "This item cannot record a check-in",
    }),
    {
      status: 409,
      headers: { "Content-Type": "application/json" },
    }
  )
}

function assertCurrentDashboardDate(date: string, today: string) {
  assertDateNotInFuture(date, today)
  if (date !== today) {
    throw new CheckInMutationConflictError(
      "The dashboard date changed before this request completed",
      "DATE_CHANGED"
    )
  }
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
    assertCurrentDashboardDate(date, today)
    const checkIn = await timing.measure("save_and_streaks", () =>
      recordHabitCheckIn(
        session.user.id,
        itemId,
        date,
        {
          actualAmount: body.actualAmount,
          restReasonTag: body.restReasonTag,
          notes: body.notes,
          nextIntent: body.nextIntent,
        },
        {
          timeZone,
          streakAsOfDate: today,
          mutationId,
          expectedCheckInId: body.expectedCheckInId,
          expectedVersion: body.expectedVersion,
          expectedUpdatedAt: body.expectedUpdatedAt,
          locale: body.locale,
        }
      )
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
      return mutationConflictResponse(error)
    }
    if (!(error instanceof Error)) {
      return new Response("Internal Server Error", { status: 500 })
    }
    if (error.message === "Item not found or unauthorized") {
      return new Response("Forbidden", { status: 403 })
    }
    if (
      error.message === "Item type does not support habit check-ins" ||
      error.message === "Archived items cannot record check-ins"
    ) {
      return itemNotEditableResponse()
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

    const rawMutationId = req.headers.get("Idempotency-Key")
    const parsedMutationId = checkInMutationIdSchema.safeParse(rawMutationId)
    if (rawMutationId !== null && !parsedMutationId.success) {
      return new Response(
        JSON.stringify([
          {
            path: ["Idempotency-Key"],
            message: "Invalid idempotency key",
          },
        ]),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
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
    const rawExpectedUpdatedAt = searchParams.get("expectedUpdatedAt")
    const parsedExpectedUpdatedAt = z
      .string()
      .datetime()
      .safeParse(rawExpectedUpdatedAt)
    if (rawExpectedUpdatedAt !== null && !parsedExpectedUpdatedAt.success) {
      return new Response(
        JSON.stringify([
          {
            path: ["expectedUpdatedAt"],
            message: "Invalid expected update timestamp",
          },
        ]),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    }
    const rawExpectedVersion = searchParams.get("expectedVersion")
    const parsedExpectedVersion = z
      .string()
      .regex(/^(0|[1-9]\d*)$/)
      .transform(Number)
      .pipe(z.number().int().min(0).max(MAX_CHECK_IN_VERSION))
      .safeParse(rawExpectedVersion)
    if (rawExpectedVersion !== null && !parsedExpectedVersion.success) {
      return new Response(
        JSON.stringify([
          {
            path: ["expectedVersion"],
            message: "Invalid expected check-in version",
          },
        ]),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    }
    const rawExpectedCheckInId = searchParams.get("expectedCheckInId")
    const parsedExpectedCheckInId =
      checkInIdSchema.safeParse(rawExpectedCheckInId)
    if (rawExpectedCheckInId !== null && !parsedExpectedCheckInId.success) {
      return new Response(
        JSON.stringify([
          {
            path: ["expectedCheckInId"],
            message: "Invalid expected check-in identifier",
          },
        ]),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    }

    const timeZone = await timing.measure("user_timezone", () =>
      getUserTimeZone(session.user.id)
    )
    const today = await timing.measure("user_date", () =>
      getUserToday(session.user.id, new Date(), timeZone)
    )
    const date = parsedDate.data || today
    assertCurrentDashboardDate(date, today)

    const result = await timing.measure("save_and_streaks", () =>
      deleteHabitCheckIn(session.user.id, itemId, date, {
        streakAsOfDate: today,
        ...(parsedMutationId.success
          ? { mutationId: parsedMutationId.data }
          : {}),
        ...(rawExpectedCheckInId !== null && parsedExpectedCheckInId.success
          ? { expectedCheckInId: parsedExpectedCheckInId.data }
          : {}),
        ...(parsedExpectedUpdatedAt.success
          ? { expectedUpdatedAt: parsedExpectedUpdatedAt.data }
          : {}),
        ...(rawExpectedVersion !== null && parsedExpectedVersion.success
          ? { expectedVersion: parsedExpectedVersion.data }
          : {}),
      })
    )

    return new Response(JSON.stringify(result), {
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
    if (error instanceof CheckInMutationConflictError) {
      return mutationConflictResponse(error)
    }
    if (!(error instanceof Error)) {
      return new Response("Internal Server Error", { status: 500 })
    }
    if (error.message === "Item not found or unauthorized") {
      return new Response("Forbidden", { status: 403 })
    }
    if (error.message === "Item type does not support habit check-ins") {
      return itemNotEditableResponse()
    }
    return new Response("Internal Server Error", { status: 500 })
  }
}
