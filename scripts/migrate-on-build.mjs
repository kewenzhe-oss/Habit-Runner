import { spawnSync } from "node:child_process"

if (process.env.RUN_DB_MIGRATIONS_ON_BUILD !== "true") {
  process.exit(0)
}

const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm"
const result = spawnSync(command, ["exec", "prisma", "migrate", "deploy"], {
  env: process.env,
  stdio: "inherit",
})

if (result.error) {
  console.error("Unable to run Prisma migrations:", result.error.message)
  process.exit(1)
}

process.exit(result.status ?? 1)
