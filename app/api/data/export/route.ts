import { NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"

import { BackupTooLargeError, exportUserData } from "@/lib/api/data-sync"
import { authOptions } from "@/lib/auth"

export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const data = await exportUserData(session.user.id)
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition":
          'attachment; filename="habit-runner-backup.json"',
      },
    })
  } catch (error) {
    if (error instanceof BackupTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 })
    }
    console.error("Export data failed:", error)
    return NextResponse.json(
      { error: "Failed to export data" },
      { status: 500 }
    )
  }
}
