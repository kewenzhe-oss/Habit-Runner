"use client"

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body
        style={{
          alignItems: "center",
          background: "#09090b",
          color: "#fafafa",
          display: "flex",
          fontFamily: "system-ui, sans-serif",
          justifyContent: "center",
          margin: 0,
          minHeight: "100vh",
          padding: 24,
        }}
      >
        <main style={{ maxWidth: 520, textAlign: "center" }}>
          <h1 style={{ fontSize: 28, margin: 0 }}>
            Habit Runner could not start
          </h1>
          <p style={{ color: "#a1a1aa", lineHeight: 1.6, marginTop: 16 }}>
            Reload the application to try again. If the problem continues,
            contact the operator with reference{" "}
            <code>{error.digest || "unavailable"}</code>.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              background: "#fafafa",
              border: 0,
              borderRadius: 10,
              color: "#111",
              cursor: "pointer",
              fontWeight: 600,
              marginTop: 20,
              minHeight: 44,
              padding: "0 20px",
            }}
          >
            Reload application
          </button>
        </main>
      </body>
    </html>
  )
}
