import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { createCategory, getUserCategories } from "@/lib/api/categories"
import { readJsonRequest, responseForHttpRequestError } from "@/lib/api/request"
import { authOptions } from "@/lib/auth"
import { hexColorSchema } from "@/lib/validations/common"

const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(32),
  colorCode: hexColorSchema.optional(),
})

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const categories = await getUserCategories(session.user.id)
    return NextResponse.json(categories, {
      headers: { "Cache-Control": "private, no-store" },
    })
  } catch (error) {
    console.error("GET /api/categories error:", error)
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
    const body = categoryCreateSchema.parse(json)

    const category = await createCategory(
      session.user.id,
      body.name,
      body.colorCode
    )
    return NextResponse.json(category, { status: 201 })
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
    console.error("POST /api/categories error:", error)
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    )
  }
}
