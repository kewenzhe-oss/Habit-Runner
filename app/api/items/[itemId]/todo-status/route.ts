import { NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { z } from "zod"

import {
  assertDateNotInFuture,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { db } from "@/lib/db"
import { getCalendarWeekDates } from "@/lib/domain/date"
import { todoStatusSchema } from "@/lib/validations/checkin"

interface RouteProps {
  params: Promise<{ itemId: string }>
}

export async function PATCH(req: Request, { params }: RouteProps) {
  try {
    const { itemId } = await params
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const json = await readJsonRequest(req)
    const body = todoStatusSchema.parse(json)

    const today = await getUserToday(session.user.id)
    const date = body.date || today
    assertDateNotInFuture(date, today)

    const result = await db.$transaction(async (tx) => {
      const item = await tx.item.findFirst({
        where: { id: itemId, userId: session.user.id },
      })

      if (!item) {
        return { kind: "forbidden" as const }
      }
      if (item.type !== "TODO") {
        return { kind: "invalid_type" as const }
      }

      const recurrence = item.todoRecurrence
      const isRecurring = recurrence === "WEEKLY" || recurrence === "MONTHLY"
      const nextItemStatus =
        body.status === "COMPLETED" && isRecurring ? "ACTIVE" : body.status

      const nextItem = await tx.item.update({
        where: { id: itemId },
        data: { status: nextItemStatus, updatedAt: new Date() },
      })

      let todayCheckIn = null
      if (body.status === "COMPLETED") {
        todayCheckIn = await tx.checkIn.upsert({
          where: { itemId_date: { itemId, date } },
          update: {
            status: "COMPLETED",
            actualEnergy: body.actualEnergy || "NORMAL",
            completionRate: 100,
            actionText: `已完成：${item.title}`,
            notes: body.notes,
          },
          create: {
            userId: session.user.id,
            itemId,
            date,
            status: "COMPLETED",
            actualEnergy: body.actualEnergy || "NORMAL",
            completionRate: 100,
            actionText: `已完成：${item.title}`,
            notes: body.notes,
          },
        })
      } else if (body.status === "ACTIVE") {
        if (recurrence === "WEEKLY") {
          const weekDates = getCalendarWeekDates(date)
          await tx.checkIn.deleteMany({
            where: {
              itemId,
              userId: session.user.id,
              date: { gte: weekDates[0], lte: weekDates[6] },
              status: "COMPLETED",
            },
          })
        } else if (recurrence === "MONTHLY") {
          const monthPrefix = date.slice(0, 7)
          await tx.checkIn.deleteMany({
            where: {
              itemId,
              userId: session.user.id,
              date: { startsWith: monthPrefix },
              status: "COMPLETED",
            },
          })
        } else {
          await tx.checkIn.deleteMany({
            where: {
              itemId,
              userId: session.user.id,
              date,
              status: "COMPLETED",
            },
          })
        }
      }

      return { kind: "ok" as const, data: { ...nextItem, todayCheckIn } }
    })

    if (result.kind === "forbidden") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }
    if (result.kind === "invalid_type") {
      return NextResponse.json({ error: "Invalid item type" }, { status: 409 })
    }

    return NextResponse.json(result.data)
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return NextResponse.json(error.issues, { status: 422 })
    }
    console.error("PATCH /api/items/[itemId]/todo-status error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
