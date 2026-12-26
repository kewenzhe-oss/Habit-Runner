import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { deleteCategory, updateCategory } from "@/lib/api/categories"
import {
  assertTrustedMutation,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { authOptions } from "@/lib/auth"
import { hexColorSchema } from "@/lib/validations/common"

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).max(32).optional(),
  colorCode: hexColorSchema.optional(),
})

interface RouteProps {
  params: Promise<{ categoryId: string }>
}

export async function PATCH(req: Request, { params }: RouteProps) {
  try {
    const { categoryId } = await params
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const json = await readJsonRequest(req)
    const body = categoryUpdateSchema.parse(json)

    const updated = await updateCategory(categoryId, session.user.id, body)
    if (!updated) {
      return NextResponse.json({ error: "Category not found" }, { status: 404 })
    }

    return NextResponse.json(updated)
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return NextResponse.json(error.issues, { status: 422 })
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Category already exists" },
        { status: 409 }
      )
    }
    console.error("PATCH /api/categories/[categoryId] error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}

export async function DELETE(req: Request, { params }: RouteProps) {
  try {
    assertTrustedMutation(req)
    const { categoryId } = await params
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const success = await deleteCategory(categoryId, session.user.id)
    if (!success) {
      return NextResponse.json({ error: "Category not found" }, { status: 404 })
    }

    return new Response(null, { status: 204 })
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    console.error("DELETE /api/categories/[categoryId] error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
