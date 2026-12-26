import { NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { z } from "zod"

import {
  CategoryNotFoundError,
  createItem,
  getUserItems,
} from "@/lib/api/items"
import { readJsonRequest, responseForHttpRequestError } from "@/lib/api/request"
import { authOptions } from "@/lib/auth"
import {
  itemCreateSchema,
  itemTypeEnum,
  layerEnum,
} from "@/lib/validations/item"

const itemQuerySchema = z.object({
  type: itemTypeEnum.optional(),
  layer: layerEnum.optional(),
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"]).optional(),
})

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const parsedQuery = itemQuerySchema.safeParse({
      type: searchParams.get("type") ?? undefined,
      layer: searchParams.get("layer") ?? undefined,
      status: searchParams.get("status") ?? undefined,
    })

    if (!parsedQuery.success) {
      return NextResponse.json(
        { error: "Invalid query parameters", issues: parsedQuery.error.issues },
        { status: 400 }
      )
    }

    const items = await getUserItems(session.user.id, parsedQuery.data)
    return NextResponse.json(items, {
      headers: { "Cache-Control": "private, no-store" },
    })
  } catch (error) {
    console.error("GET /api/items error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const json = await readJsonRequest(req)
    const body = itemCreateSchema.parse(json)

    const item = await createItem(session.user.id, body)
    return NextResponse.json(item, { status: 201 })
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return NextResponse.json(error.issues, { status: 422 })
    }
    if (error instanceof CategoryNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 })
    }
    console.error("POST /api/items error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
