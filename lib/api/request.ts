import { NextResponse } from "next/server"

export const STANDARD_JSON_LIMIT_BYTES = 512 * 1024
export const IMPORT_JSON_LIMIT_BYTES = 25 * 1024 * 1024
export const MIGRATION_JSON_LIMIT_BYTES = 5 * 1024 * 1024

export class HttpRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
    this.name = "HttpRequestError"
  }
}

function getRequestOrigins(req: Request): Set<string> {
  const origins = new Set<string>([new URL(req.url).origin])
  const forwardedHost = req.headers.get("x-forwarded-host")
  const forwardedProtocol = req.headers.get("x-forwarded-proto")
  const host = forwardedHost || req.headers.get("host")

  if (host && forwardedProtocol) {
    origins.add(`${forwardedProtocol}://${host}`)
  }

  for (const configuredOrigin of [
    process.env.NEXTAUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    ...(process.env.NEXTAUTH_ALLOWED_ORIGINS || "").split(","),
  ]) {
    if (!configuredOrigin?.trim()) continue
    try {
      origins.add(new URL(configuredOrigin.trim()).origin)
    } catch {
      // Ignore malformed optional deployment configuration.
    }
  }

  return origins
}

export function assertTrustedMutation(req: Request) {
  const fetchSite = req.headers.get("sec-fetch-site")
  if (fetchSite === "cross-site") {
    throw new HttpRequestError("Cross-site requests are not allowed", 403)
  }

  const origin = req.headers.get("origin")
  if (origin && !getRequestOrigins(req).has(origin)) {
    throw new HttpRequestError("Request origin is not allowed", 403)
  }
}

export function assertDateNotInFuture(date: string, today: string) {
  if (date > today) {
    throw new HttpRequestError("Future dates are not allowed", 422)
  }
}

function assertJsonContentType(req: Request) {
  const contentType = req.headers.get("content-type")?.toLowerCase()
  if (!contentType?.split(";")[0].trim().startsWith("application/json")) {
    throw new HttpRequestError("Content-Type must be application/json", 415)
  }
}

async function readBodyWithLimit(
  req: Request,
  maxBytes: number
): Promise<string> {
  const declaredLength = Number(req.headers.get("content-length"))
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new HttpRequestError("Request body is too large", 413)
  }

  if (!req.body) {
    throw new HttpRequestError("Request body is required", 400)
  }

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel()
        throw new HttpRequestError("Request body is too large", 413)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }

  return new TextDecoder().decode(merged)
}

export async function readJsonRequest(
  req: Request,
  maxBytes: number = STANDARD_JSON_LIMIT_BYTES
): Promise<unknown> {
  assertTrustedMutation(req)
  assertJsonContentType(req)
  const rawBody = await readBodyWithLimit(req, maxBytes)

  try {
    return JSON.parse(rawBody)
  } catch {
    throw new HttpRequestError("Invalid JSON payload", 400)
  }
}

export function responseForHttpRequestError(
  error: unknown
): NextResponse | null {
  if (!(error instanceof HttpRequestError)) return null
  return NextResponse.json({ error: error.message }, { status: error.status })
}
