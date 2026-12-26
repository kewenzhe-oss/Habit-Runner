/**
 * A retry must reuse the same key, while a user-initiated resubmit gets a new
 * one. The fallback only needs collision resistance, so it avoids dependencies
 * for older embedded browsers that do not expose crypto.randomUUID().
 */
export function createClientMutationId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID()
  }

  return [
    "mutation",
    Date.now().toString(36),
    Math.random().toString(36).slice(2),
    Math.random().toString(36).slice(2),
  ].join("-")
}

export type ClientMutationKey = {
  fingerprint: string
  id: string
}

/**
 * Keep an idempotency key stable while the user retries the same submission.
 * A changed payload or expected revision starts a new logical mutation.
 */
export function getOrCreateClientMutation(
  current: ClientMutationKey | null,
  fingerprint: string
): ClientMutationKey {
  if (current?.fingerprint === fingerprint) return current
  return {
    fingerprint,
    id: createClientMutationId(),
  }
}
