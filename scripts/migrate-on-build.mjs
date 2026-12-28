import { spawnSync } from "node:child_process"
import { PrismaClient } from "@prisma/client"

const LEGACY_MIGRATIONS = [
  "20260828000000_postgresql_baseline",
  "20260828001000_adopt_existing_habit_runner",
  "20260911000000_add_item_priority",
  "20260912000000_add_checkin_next_intent",
]

if (process.env.RUN_DB_MIGRATIONS_ON_BUILD !== "true") {
  process.exit(0)
}

function runPrismaMigration(args) {
  const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm"
  return spawnSync(command, ["exec", "prisma", "migrate", ...args], {
    env: process.env,
    stdio: "inherit",
  })
}

function getExpectedLegacyMigrations(columns) {
  const hasColumn = (table, column) =>
    columns.some(
      (entry) => entry.table_name === table && entry.column_name === column
    )

  const migrations = [LEGACY_MIGRATIONS[0]]
  if (
    [
      ["items", "trigger_cue"],
      ["items", "quit_context"],
      ["items", "high_risk_window"],
      ["items", "todo_recurrence"],
    ].every(([table, column]) => hasColumn(table, column))
  ) {
    migrations.push(LEGACY_MIGRATIONS[1])
  }
  if (migrations.length === 2 && hasColumn("items", "priority")) {
    migrations.push(LEGACY_MIGRATIONS[2])
  }
  if (migrations.length === 3 && hasColumn("check_ins", "next_intent")) {
    migrations.push(LEGACY_MIGRATIONS[3])
  }
  return migrations
}

async function markExistingProductionSchemaAsApplied() {
  const prisma = new PrismaClient()

  try {
    const [schemaState] = await prisma.$queryRawUnsafe(`
      SELECT
        (
          to_regclass('public.users') IS NOT NULL
          AND to_regclass('public.items') IS NOT NULL
          AND to_regclass('public.check_ins') IS NOT NULL
        ) AS "hasCoreSchema",
        to_regclass('public._prisma_migrations') IS NOT NULL
          AS "hasMigrationHistory"
    `)

    if (!schemaState?.hasCoreSchema) return

    const columns = await prisma.$queryRawUnsafe(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('items', 'check_ins')
    `)
    const expectedMigrations = getExpectedLegacyMigrations(columns)
    const appliedMigrations = schemaState.hasMigrationHistory
      ? await prisma.$queryRawUnsafe(`
          SELECT migration_name
          FROM "_prisma_migrations"
          WHERE finished_at IS NOT NULL
            AND rolled_back_at IS NULL
        `)
      : []
    const appliedNames = new Set(
      appliedMigrations.map((migration) => migration.migration_name)
    )

    for (const migration of expectedMigrations) {
      if (appliedNames.has(migration)) continue

      console.log(`Baselining existing production migration: ${migration}`)
      const result = runPrismaMigration(["resolve", "--applied", migration])
      if (result.error) {
        console.error(
          `Unable to baseline Prisma migration ${migration}:`,
          result.error.message
        )
        process.exit(1)
      }
      if (result.status !== 0) process.exit(result.status ?? 1)
    }
  } finally {
    await prisma.$disconnect()
  }
}

await markExistingProductionSchemaAsApplied()

const result = runPrismaMigration(["deploy"])
if (result.error) {
  console.error("Unable to run Prisma migrations:", result.error.message)
  process.exit(1)
}

process.exit(result.status ?? 1)
