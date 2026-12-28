import { NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"

import {
  BackupImportError,
  importUserData,
  previewUserDataImport,
  type UserBackupData,
} from "@/lib/api/data-sync"
import {
  IMPORT_JSON_LIMIT_BYTES,
  readJsonRequest,
  responseForHttpRequestError,
} from "@/lib/api/request"
import { authOptions } from "@/lib/auth"
import { backupImportSchema } from "@/lib/validations/data-sync"

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await readJsonRequest(req, IMPORT_JSON_LIMIT_BYTES)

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

    if (new URL(req.url).searchParams.get("preview") === "1") {
      const preview = await previewUserDataImport(
        session.user.id,
        parsed.data as UserBackupData
      )
      return NextResponse.json(preview, {
        headers: { "Cache-Control": "private, no-store" },
      })
    }

    const result = await importUserData(
      session.user.id,
      parsed.data as UserBackupData
    )
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    const requestError = responseForHttpRequestError(error)
    if (requestError) return requestError
    if (error instanceof BackupImportError) {
      return NextResponse.json({ error: error.message }, { status: 422 })
    }
    console.error("Import data failed:", error)
    return NextResponse.json(
      { error: "Failed to import data" },
      { status: 500 }
    )
  }
}
