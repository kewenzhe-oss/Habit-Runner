import { getServerSession } from "next-auth/next"
import { NextResponse } from "next/server"

import { authOptions } from "@/lib/auth"
import { importUserData, type UserBackupData } from "@/lib/api/data-sync"
import { backupImportSchema } from "@/lib/validations/data-sync"

const MAX_IMPORT_BYTES = 5 * 1024 * 1024 // 5 MB

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const contentLengthHeader = req.headers.get("content-length")
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader)
      if (Number.isFinite(contentLength) && contentLength > MAX_IMPORT_BYTES) {
        return NextResponse.json(
          { error: "Backup file exceeds 5 MB limit" },
          { status: 413 }
        )
      }
    }

    const rawText = await req.text()
    if (Buffer.byteLength(rawText, "utf8") > MAX_IMPORT_BYTES) {
      return NextResponse.json(
        { error: "Backup file exceeds 5 MB limit" },
        { status: 413 }
      )
    }

    let body: unknown
    try {
      body = JSON.parse(rawText)
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 }
      )
    }

    const parsed = backupImportSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid backup data structure",
          issues: parsed.error.issues.slice(0, 10),
        },
        { status: 422 }
      )
    }

    const result = await importUserData(
      session.user.id,
      parsed.data as UserBackupData
    )
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    console.error("Import data failed:", error)
    return NextResponse.json(
      { error: "Failed to import data" },
      { status: 500 }
    )
  }
}
