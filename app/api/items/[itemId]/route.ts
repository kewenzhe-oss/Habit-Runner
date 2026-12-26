import { NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { z } from "zod"

import {
  archiveOrDeleteItem,
  CategoryNotFoundError,
  getUserItemById,
  updateItem,
} from "@/lib/api/items"
import {
  assertTrustedMutation,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { authOptions } from "@/lib/auth"
import { itemUpdateSchema } from "@/lib/validations/item"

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

    const item = await getUserItemById(itemId, session.user.id)
    if (!item) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 })
    }

    return NextResponse.json(item, {
      headers: { "Cache-Control": "private, no-store" },
    })
  } catch (error) {
    console.error("GET /api/items/[itemId] error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}

export async function PATCH(req: Request, { params }: RouteProps) {
  try {
    const { itemId } = await params
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const json = await readJsonRequest(req)
    const body = itemUpdateSchema.parse(json)

    const updated = await updateItem(itemId, session.user.id, body)
    if (!updated) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 })
    }

    return NextResponse.json(updated)
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return NextResponse.json(error.issues, { status: 422 })
    }
    if (error instanceof CategoryNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 })
    }
    console.error("PATCH /api/items/[itemId] error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}

export async function DELETE(req: Request, { params }: RouteProps) {
  try {
    assertTrustedMutation(req)
    const { itemId } = await params
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return new Response("Unauthorized", { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const permanent = searchParams.get("permanent") === "true"

    const success = await archiveOrDeleteItem(
      itemId,
      session.user.id,
      permanent ? "delete" : "archive"
    )

    if (!success) {
      return new Response("Not Found", { status: 404 })
    }

    return new Response(null, { status: 204 })
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    console.error("DELETE /api/items/[itemId] error:", error)
    return new Response("Internal Server Error", { status: 500 })
  }
}
