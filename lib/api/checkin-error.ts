export type CheckInMutationConflictCode =
  | "STALE_REVISION"
  | "DATE_CHANGED"
  | "IDEMPOTENCY_CONFLICT"
  | "IDEMPOTENCY_IN_PROGRESS"
  | "ITEM_NOT_EDITABLE"

export class CheckInMutationConflictError extends Error {
  readonly code: CheckInMutationConflictCode

  constructor(
    message = "Check-in write was superseded by another update",
    code: CheckInMutationConflictCode = "STALE_REVISION"
  ) {
    super(message)
    this.name = "CheckInMutationConflictError"
    this.code = code
  }
}

export function isStaleCheckInConflict(error: unknown) {
  return (
    error instanceof CheckInMutationConflictError &&
    error.code === "STALE_REVISION"
  )
}

export async function throwIfCheckInConflict(response: Response) {
  if (response.status !== 409) return

  let code: CheckInMutationConflictCode = "STALE_REVISION"
  let message = "This check-in could not be saved"
  try {
    const body: unknown = await response.json()
    if (body && typeof body === "object") {
      const record = body as Record<string, unknown>
      if (
        record.code === "STALE_REVISION" ||
        record.code === "DATE_CHANGED" ||
        record.code === "IDEMPOTENCY_CONFLICT" ||
        record.code === "IDEMPOTENCY_IN_PROGRESS" ||
        record.code === "ITEM_NOT_EDITABLE"
      ) {
        code = record.code
      }
      if (typeof record.message === "string") {
        message = record.message
      }
    }
  } catch {
    // Older servers returned text or an empty conflict response.
  }
  throw new CheckInMutationConflictError(message, code)
}
