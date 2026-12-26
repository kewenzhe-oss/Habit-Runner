import { NextResponse } from "next/server"
import { Prisma, type Item } from "@prisma/client"
import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { CheckInMutationConflictError } from "@/lib/api/checkin-error"
import { readJsonRequest, responseForHttpRequestError } from "@/lib/api/request"
import { getUserTimeZone, getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { db } from "@/lib/db"
import { getCalendarWeekDates } from "@/lib/domain/date"
import {
  checkInMutationIdSchema,
  todoStatusSchema,
} from "@/lib/validations/checkin"

interface RouteProps {
  params: Promise<{ itemId: string }>
}

type TodoStatusBody = z.infer<typeof todoStatusSchema>
type TodoMutationOperation = "TODO_COMPLETE" | "TODO_REOPEN"

const MUTATION_RECEIPT_RETENTION_MS = 24 * 60 * 60 * 1000

type SerializedTodoCheckIn = {
  id: string
  date: string
  version: number
  updatedAt: string
  status: string
  actualEnergy: string | null
  notes: string | null
}

type TodoStatusResult = {
  id: string
  status: string
  updatedAt: string
  todayCheckIn: SerializedTodoCheckIn | null
}

function getOperation(status: TodoStatusBody["status"]): TodoMutationOperation {
  return status === "COMPLETED" ? "TODO_COMPLETE" : "TODO_REOPEN"
}

function createRequestFingerprint(
  itemId: string,
  date: string,
  body: TodoStatusBody
) {
  return JSON.stringify({
    itemId,
    date,
    status: body.status,
    expectedItemStatus: body.expectedItemStatus ?? null,
    expectedItemUpdatedAt: body.expectedItemUpdatedAt ?? null,
    expectedCheckInId: body.expectedCheckInId ?? null,
    expectedCheckInVersion: body.expectedCheckInVersion ?? null,
    expectedCheckInUpdatedAt: body.expectedCheckInUpdatedAt ?? null,
    expectedCheckInDate: body.expectedCheckInDate ?? null,
    actualEnergy: body.actualEnergy ?? null,
    notes: body.notes ?? null,
    locale: body.locale ?? null,
  })
}

function serializeResult(
  item: {
    id: string
    status: string
    updatedAt: Date
  },
  checkIn: {
    id: string
    date: string
    version: number
    updatedAt: Date
    status: string
    actualEnergy: string | null
    notes: string | null
  } | null
): TodoStatusResult {
  return {
    id: item.id,
    status: item.status,
    updatedAt: item.updatedAt.toISOString(),
    todayCheckIn: checkIn
      ? {
          id: checkIn.id,
          date: checkIn.date,
          version: checkIn.version,
          updatedAt: checkIn.updatedAt.toISOString(),
          status: checkIn.status,
          actualEnergy: checkIn.actualEnergy,
          notes: checkIn.notes,
        }
      : null,
  }
}

function hydrateResult(value: string): TodoStatusResult {
  const parsed: unknown = JSON.parse(value)
  if (!parsed || typeof parsed !== "object") {
    throw new CheckInMutationConflictError(
      "Stored task result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }
  const record = parsed as Record<string, unknown>
  if (
    typeof record.id !== "string" ||
    typeof record.status !== "string" ||
    typeof record.updatedAt !== "string"
  ) {
    throw new CheckInMutationConflictError(
      "Stored task result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }
  if (record.todayCheckIn !== null && typeof record.todayCheckIn !== "object") {
    throw new CheckInMutationConflictError(
      "Stored task check-in result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }
  return record as TodoStatusResult
}

async function readReplay(
  client: Prisma.TransactionClient | typeof db,
  userId: string,
  itemId: string,
  date: string,
  mutationId: string,
  operation: TodoMutationOperation,
  requestFingerprint: string
): Promise<TodoStatusResult | null> {
  const receipt = await client.checkInMutation.findUnique({
    where: { id: mutationId },
  })
  if (!receipt) return null
  if (
    receipt.userId !== userId ||
    receipt.itemId !== itemId ||
    receipt.date !== date ||
    receipt.operation !== operation ||
    receipt.requestFingerprint !== requestFingerprint
  ) {
    throw new CheckInMutationConflictError(
      "Idempotency key was already used for a different task update",
      "IDEMPOTENCY_CONFLICT"
    )
  }
  if (
    Date.now() - receipt.createdAt.getTime() >
    MUTATION_RECEIPT_RETENTION_MS
  ) {
    throw new CheckInMutationConflictError(
      "Idempotency key has expired",
      "IDEMPOTENCY_CONFLICT"
    )
  }
  if (!receipt.resultJson || !receipt.resultUpdatedAt) {
    throw new CheckInMutationConflictError(
      "A previous task update did not finish",
      "IDEMPOTENCY_IN_PROGRESS"
    )
  }

  const result = hydrateResult(receipt.resultJson)
  const currentItem = await client.item.findFirst({
    where: { id: itemId, userId },
    select: { updatedAt: true },
  })
  if (
    !currentItem ||
    currentItem.updatedAt.toISOString() !== result.updatedAt
  ) {
    throw new CheckInMutationConflictError()
  }
  if (result.todayCheckIn) {
    const currentCheckIn = await client.checkIn.findUnique({
      where: { id: result.todayCheckIn.id },
      select: { version: true },
    })
    if (
      !currentCheckIn ||
      currentCheckIn.version !== result.todayCheckIn.version
    ) {
      throw new CheckInMutationConflictError()
    }
  }
  return result
}

function getOccurrenceWindow(
  date: string,
  recurrence: string | null
): { gte: string; lte: string } {
  if (recurrence === "WEEKLY") {
    const weekDates = getCalendarWeekDates(date)
    return { gte: weekDates[0], lte: weekDates[6] }
  }
  if (recurrence === "MONTHLY") {
    return {
      gte: `${date.slice(0, 7)}-01`,
      lte: `${date.slice(0, 7)}-31`,
    }
  }
  return { gte: date, lte: date }
}

function assertExpectedOccurrence(
  current: {
    id: string
    date: string
    version: number
    updatedAt: Date
  } | null,
  body: TodoStatusBody,
  recurrence: string | null,
  itemId: string
) {
  const expectsAnOccurrence =
    body.expectedCheckInId != null ||
    body.expectedCheckInVersion != null ||
    body.expectedCheckInUpdatedAt != null ||
    body.expectedCheckInDate != null

  if (!current) {
    if (expectsAnOccurrence) throw new CheckInMutationConflictError()
    return
  }

  const expectedSyntheticMonthlyOccurrence =
    recurrence === "MONTHLY" &&
    body.expectedCheckInId === `monthly-${itemId}-${current.date}`
  const identityMatches =
    current.id === body.expectedCheckInId ||
    (expectedSyntheticMonthlyOccurrence &&
      body.expectedCheckInDate != null &&
      current.date === body.expectedCheckInDate)
  if (!identityMatches) throw new CheckInMutationConflictError()
  if (
    body.expectedCheckInVersion != null &&
    current.version !== body.expectedCheckInVersion
  ) {
    throw new CheckInMutationConflictError()
  }
  if (
    body.expectedCheckInUpdatedAt != null &&
    current.updatedAt.toISOString() !== body.expectedCheckInUpdatedAt
  ) {
    throw new CheckInMutationConflictError()
  }
}

function conflictResponse(error: CheckInMutationConflictError) {
  return NextResponse.json(
    { code: error.code, message: error.message },
    { status: 409 }
  )
}

export async function PATCH(req: Request, { params }: RouteProps) {
  try {
    const { itemId } = await params
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = todoStatusSchema.parse(await readJsonRequest(req))
    const rawMutationId = req.headers.get("Idempotency-Key")
    const parsedMutationId =
      rawMutationId === null
        ? null
        : checkInMutationIdSchema.safeParse(rawMutationId)
    if (rawMutationId !== null && !parsedMutationId?.success) {
      return NextResponse.json(
        [{ path: ["Idempotency-Key"], message: "Invalid idempotency key" }],
        { status: 422 }
      )
    }
    const mutationId = parsedMutationId?.success
      ? parsedMutationId.data
      : undefined

    const timeZone = await getUserTimeZone(session.user.id)
    const today = await getUserToday(session.user.id, new Date(), timeZone)
    const date = body.date || today
    if (date > today) {
      return NextResponse.json(
        { error: "Future dates are not allowed" },
        { status: 422 }
      )
    }
    if (date !== today) {
      throw new CheckInMutationConflictError(
        "The dashboard date changed before this request completed",
        "DATE_CHANGED"
      )
    }

    const operation = getOperation(body.status)
    const requestFingerprint = createRequestFingerprint(itemId, date, body)
    const updateOccurrence = async (
      tx: Prisma.TransactionClient,
      item: Item
    ): Promise<TodoStatusResult> => {
      if (item.status === "ARCHIVED") {
        throw new CheckInMutationConflictError(
          "Archived tasks cannot be updated",
          "ITEM_NOT_EDITABLE"
        )
      }
      if (
        body.expectedItemStatus != null &&
        item.status !== body.expectedItemStatus
      ) {
        throw new CheckInMutationConflictError()
      }
      if (
        body.expectedItemUpdatedAt != null &&
        item.updatedAt.toISOString() !== body.expectedItemUpdatedAt
      ) {
        throw new CheckInMutationConflictError()
      }

      const isRecurring =
        item.todoRecurrence === "WEEKLY" || item.todoRecurrence === "MONTHLY"
      const occurrenceWindow = getOccurrenceWindow(date, item.todoRecurrence)
      const currentOccurrence = await tx.checkIn.findFirst({
        where: {
          itemId,
          userId: session.user.id,
          status: "COMPLETED",
          date: occurrenceWindow,
        },
        orderBy: { date: "desc" },
      })
      assertExpectedOccurrence(
        currentOccurrence,
        body,
        item.todoRecurrence,
        itemId
      )

      const nextItemStatus =
        body.status === "COMPLETED" && isRecurring
          ? ("ACTIVE" as const)
          : body.status
      const updatedItem = await tx.item.updateMany({
        where: {
          id: itemId,
          userId: session.user.id,
          status: item.status,
          updatedAt: item.updatedAt,
        },
        data: { status: nextItemStatus, updatedAt: new Date() },
      })
      if (updatedItem.count !== 1) {
        throw new CheckInMutationConflictError()
      }

      let todayCheckIn = null
      if (body.status === "COMPLETED") {
        const completionData = {
          status: "COMPLETED" as const,
          actualEnergy: body.actualEnergy || "NORMAL",
          completionRate: 100,
          actionText:
            body.locale === "en"
              ? `Completed: ${item.title}`
              : `已完成：${item.title}`,
          notes: body.notes,
          version: { increment: 1 },
          updatedAt: new Date(),
        }
        if (currentOccurrence) {
          const updatedOccurrence = await tx.checkIn.updateMany({
            where: {
              id: currentOccurrence.id,
              version: currentOccurrence.version,
            },
            data: completionData,
          })
          if (updatedOccurrence.count !== 1) {
            throw new CheckInMutationConflictError()
          }
          todayCheckIn = await tx.checkIn.findUnique({
            where: { id: currentOccurrence.id },
          })
        } else {
          try {
            todayCheckIn = await tx.checkIn.create({
              data: {
                userId: session.user.id,
                itemId,
                date,
                version: 1,
                status: "COMPLETED",
                actualEnergy: body.actualEnergy || "NORMAL",
                completionRate: 100,
                actionText:
                  body.locale === "en"
                    ? `Completed: ${item.title}`
                    : `已完成：${item.title}`,
                notes: body.notes,
              },
            })
          } catch (error: unknown) {
            if (
              error instanceof Prisma.PrismaClientKnownRequestError &&
              error.code === "P2002"
            ) {
              throw new CheckInMutationConflictError()
            }
            throw error
          }
        }
      } else if (currentOccurrence) {
        const deletedOccurrence = await tx.checkIn.deleteMany({
          where: {
            id: currentOccurrence.id,
            version: currentOccurrence.version,
          },
        })
        if (deletedOccurrence.count !== 1) {
          throw new CheckInMutationConflictError()
        }
      }

      const currentItem = await tx.item.findUniqueOrThrow({
        where: { id: itemId },
        select: { id: true, status: true, updatedAt: true },
      })
      return serializeResult(currentItem, todayCheckIn)
    }

    let result: TodoStatusResult
    try {
      result = await db.$transaction(async (tx) => {
        if (mutationId) {
          const replay = await readReplay(
            tx,
            session.user.id,
            itemId,
            date,
            mutationId,
            operation,
            requestFingerprint
          )
          if (replay) return replay

          await tx.checkInMutation.deleteMany({
            where: {
              createdAt: {
                lt: new Date(Date.now() - MUTATION_RECEIPT_RETENTION_MS),
              },
            },
          })
          await tx.checkInMutation.create({
            data: {
              id: mutationId,
              userId: session.user.id,
              itemId,
              date,
              operation,
              requestFingerprint,
            },
          })
        }

        const item = await tx.item.findFirst({
          where: { id: itemId, userId: session.user.id },
        })
        if (!item) {
          throw new Error("Item not found or unauthorized")
        }
        if (item.type !== "TODO") {
          throw new Error("Item type does not support task updates")
        }

        const nextResult = await updateOccurrence(tx, item)
        if (mutationId) {
          await tx.checkInMutation.update({
            where: { id: mutationId },
            data: {
              resultJson: JSON.stringify(nextResult),
              resultUpdatedAt: new Date(),
            },
          })
        }
        return nextResult
      })
    } catch (error: unknown) {
      if (!mutationId || error instanceof CheckInMutationConflictError) {
        throw error
      }
      const replay = await readReplay(
        db,
        session.user.id,
        itemId,
        date,
        mutationId,
        operation,
        requestFingerprint
      ).catch(() => null)
      if (!replay) throw error
      result = replay
    }

    return NextResponse.json(result)
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return NextResponse.json(error.issues, { status: 422 })
    }
    if (error instanceof CheckInMutationConflictError) {
      return conflictResponse(error)
    }
    if (error instanceof Error) {
      if (error.message === "Item not found or unauthorized") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
      if (error.message === "Item type does not support task updates") {
        return NextResponse.json(
          { error: "Invalid item type" },
          { status: 409 }
        )
      }
    }
    console.error("PATCH /api/items/[itemId]/todo-status error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
