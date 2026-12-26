import { getServerSession } from "next-auth/next"
import { z } from "zod"

import { readJsonRequest, responseForHttpRequestError } from "@/lib/api/request"
import { authOptions } from "@/lib/auth"
import { db } from "@/lib/db"
import { userProfileUpdateSchema } from "@/lib/validations/user"

interface RouteProps {
  params: Promise<{ userId: string }>
}

export async function PATCH(req: Request, { params }: RouteProps) {
  try {
    const { userId } = await params
    const session = await getServerSession(authOptions)

    if (!session?.user || userId !== session?.user.id) {
      return new Response(null, { status: 403 })
    }

    // Edit user info based on input
    const body = await readJsonRequest(req)
    const payload = userProfileUpdateSchema.parse(body)

    const updateData: {
      name?: string
      timezone?: string
      updatedAt: Date
    } = {
      updatedAt: new Date(),
    }

    if (payload.name !== undefined) {
      updateData.name = payload.name
    }
    if (payload.timezone !== undefined) {
      updateData.timezone = payload.timezone
    }

    await db.user.update({
      where: {
        id: session.user.id,
      },
      data: updateData,
    })

    return new Response(null, { status: 200 })
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof z.ZodError) {
      return new Response(JSON.stringify(error.issues), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      })
    }

    return new Response(null, { status: 500 })
  }
}
