#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { dirname, extname, resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const sourceRevision = "d3e174d"
const inventoryPath = resolve(root, "docs/agent-context/inventory.json")
const ablationPath = resolve(root, "docs/agent-context/ablation.json")
const rootInstructionPath = resolve(root, "AGENTS.md")
const rootInstructionByteLimit = 1_800
const agentInstructionByteLimit = 6_000

const claimMappings = [
  {
    claim: "The supported toolchain is Node 20 or newer with pnpm 10 or newer.",
    source: "README.md",
    action: "completed",
    enforcedBy: ["package.json", ".github/workflows/quality.yml"],
  },
  {
    claim:
      "The client must not invent server-side statistics or trust derived fields.",
    source: "CONTRIBUTING.md",
    action: "completed",
    enforcedBy: [
      "__tests__/api/checkin-timing.test.ts",
      "__tests__/domain/dashboard-data.test.ts",
      "lib/validations/checkin.ts",
    ],
  },
  {
    claim:
      "Unknown, unscheduled, and pre-creation dates are not recorded failures.",
    source: "CONTRIBUTING.md",
    action: "completed",
    enforcedBy: [
      "__tests__/domain/date-schedule.test.ts",
      "__tests__/api/trends.test.ts",
      "__tests__/domain/dashboard-data.test.ts",
    ],
  },
  {
    claim:
      "Calendar logic uses local user dates, fixed schedules, and flexible weekly targets.",
    source: "CONTRIBUTING.md",
    action: "completed",
    enforcedBy: [
      "lib/domain/date.ts",
      "lib/domain/schedule.ts",
      "__tests__/domain/date-schedule.test.ts",
    ],
  },
  {
    claim:
      "Habit status, energy, amount, and completion are derived by domain code.",
    source: "CONTRIBUTING.md",
    action: "completed",
    enforcedBy: [
      "lib/domain/checkin.ts",
      "__tests__/domain/checkin.test.ts",
      "__tests__/domain/dashboard-data.test.ts",
    ],
  },
  {
    claim: "A missing reduction-habit record remains unknown rather than zero.",
    source: "CONTRIBUTING.md",
    action: "completed",
    enforcedBy: [
      "__tests__/api/trends.test.ts",
      "__tests__/domain/dashboard-data.test.ts",
    ],
  },
  {
    claim: "Rest remains connected to rhythm and is deduplicated by date.",
    source: "CONTRIBUTING.md",
    action: "completed",
    enforcedBy: [
      "__tests__/domain/checkin.test.ts",
      "__tests__/domain/dashboard-data.test.ts",
    ],
  },
  {
    claim: "Schema changes require deployable migrations and validation.",
    source: "CONTRIBUTING.md",
    action: "completed",
    enforcedBy: [
      ".github/workflows/quality.yml",
      "scripts/migrate-on-build.mjs",
      "prisma/schema.prisma",
    ],
  },
  {
    claim: "Primary touch targets are at least 44 CSS pixels.",
    source: "docs/ui-ux-review-2026-12-elephant-goldfish.md",
    action: "completed",
    enforcedBy: [
      "__tests__/dashboard/habit-item.test.tsx",
      "__tests__/dashboard/quit-habit-choice.test.tsx",
      "components/dashboard/habit-item.tsx",
    ],
  },
  {
    claim:
      "A measured habit opens its sheet without writing, and a binary habit remains one-tap.",
    source: "docs/ui-ux-review-2026-12-elephant-goldfish.md",
    action: "completed",
    enforcedBy: [
      "__tests__/dashboard/habit-item.test.tsx",
      "components/dashboard/habit-item.tsx",
    ],
  },
  {
    claim:
      "Pending and completed writes preserve row identity, focus, and visible order.",
    source: "docs/ui-ux-review-2026-12-elephant-goldfish.md",
    action: "completed",
    enforcedBy: [
      "__tests__/dashboard/habit-item.test.tsx",
      "__tests__/dashboard/optimistic-items.test.tsx",
      "components/dashboard/habit-list.tsx",
    ],
  },
  {
    claim: "Category filtering never changes the Today compass denominator.",
    source: "docs/ui-ux-review-2026-12-elephant-goldfish.md",
    action: "completed",
    enforcedBy: [
      "__tests__/dashboard/today-compass-card.test.tsx",
      "__tests__/dashboard/responsive-interactions.test.tsx",
    ],
  },
  {
    claim:
      "Only one category-management dialog is open during delete confirmation.",
    source: "docs/ui-ux-review-2026-12-elephant-goldfish.md",
    action: "completed",
    enforcedBy: [
      "__tests__/dashboard/category-manager.test.tsx",
      "components/dashboard/category-manager-modal.tsx",
    ],
  },
  {
    claim: "Habit mutations send the displayed date and an idempotency key.",
    source: "docs/ui-ux-review-2026-12-elephant-goldfish.md",
    action: "completed",
    enforcedBy: [
      "__tests__/api/checkin-timing.test.ts",
      "__tests__/domain/dashboard-data.test.ts",
      "lib/api/client-mutation-id.ts",
    ],
  },
  {
    claim: "Stale revisions are rejected instead of overwriting newer records.",
    source: "docs/ui-ux-review-2026-12-elephant-goldfish.md",
    action: "completed",
    enforcedBy: [
      "__tests__/domain/dashboard-data.test.ts",
      "__tests__/dashboard/undo-conflict.test.tsx",
      "lib/api/checkin-error.ts",
    ],
  },
  {
    claim: "The canonical public origin is https://habits.dpdns.org.",
    source: ".agents/skills/geo-seo-optimization/SKILL.md",
    action: "completed",
    enforcedBy: [
      "config/site.ts",
      "__tests__/seo/seo-config.test.ts",
      "scripts/verify-seo.mjs",
    ],
  },
  {
    claim:
      "Robots explicitly names AI crawlers and excludes private application routes.",
    source: ".agents/skills/geo-seo-optimization/SKILL.md",
    action: "completed",
    enforcedBy: ["app/robots.ts", "__tests__/seo/seo-config.test.ts"],
  },
  {
    claim:
      "Only intentional canonical public pages enter the sitemap; private routes use noindex.",
    source: ".agents/skills/geo-seo-optimization/SKILL.md",
    action: "completed",
    enforcedBy: [
      "app/sitemap.ts",
      "lib/seo.ts",
      "__tests__/seo/seo-config.test.ts",
    ],
  },
  {
    claim:
      "Machine-readable feeds are concise, factual, navigational, and contain no private data.",
    source: ".agents/skills/geo-seo-optimization/SKILL.md",
    action: "completed",
    enforcedBy: [
      "public/llms.txt",
      "public/llms-full.txt",
      "__tests__/seo/geo-assets.test.ts",
      "scripts/verify-seo.mjs",
    ],
  },
  {
    claim:
      "Structured data uses stable canonical IDs and never fabricates ratings or reviews.",
    source: ".agents/skills/geo-seo-optimization/SKILL.md",
    action: "completed",
    enforcedBy: [
      "lib/structured-data.ts",
      "__tests__/seo/structured-data.test.ts",
      "scripts/verify-seo.mjs",
    ],
  },
  {
    claim:
      "Product voice treats commitments seriously without shame or moral scoring.",
    source: "docs/product-voice-promise.md",
    action: "kept",
    enforcedBy: [],
  },
]

const allowedLiveText = new Set([
  "AGENTS.md",
  "CONTRIBUTING.md",
  "README.md",
  "docs/product-voice-promise.md",
  "docs/agent-context/inventory.json",
  "docs/agent-context/ablation.json",
])

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
}

function sourceCandidates() {
  return git(["ls-tree", "-r", "--name-only", sourceRevision])
    .split("\n")
    .filter((path) => {
      return (
        path === "README.md" ||
        path === "CONTRIBUTING.md" ||
        path === "AGENTS.md" ||
        path.startsWith("docs/") ||
        path.startsWith(".agents/skills/") ||
        path === ".codex/hooks.json" ||
        path === ".cursorrules" ||
        path.startsWith(".cursor/")
      )
    })
}

function classify(path) {
  if (path === "README.md") {
    return {
      kind: "public-onboarding",
      disposition: "keep",
      reason: "Setup and product orientation for human contributors.",
    }
  }
  if (path === "CONTRIBUTING.md") {
    return {
      kind: "contributor-process",
      disposition: "convert",
      reason:
        "Executable setup and check commands replaced prose domain contracts.",
    }
  }
  if (path === "docs/product-voice-promise.md") {
    return {
      kind: "irreducible-copy-judgment",
      disposition: "keep",
      reason:
        "Copy intent and emotional tone require editorial judgment; dangerous strings are covered by i18n tests.",
    }
  }
  if (path === "docs/ui-ux-review-2026-12-elephant-goldfish.md") {
    return {
      kind: "interaction-specification",
      disposition: "delete",
      reason:
        "Behavioral contracts were transferred to component, API, and domain tests.",
    }
  }
  if (path.startsWith(".agents/skills/geo-seo-optimization/")) {
    return {
      kind: "domain-skill",
      disposition: "delete",
      reason:
        "Every durable invariant is now enforced by SEO tests, the SEO verifier, typed config, and CI.",
    }
  }
  if (path.startsWith(".agents/skills/impeccable/")) {
    return {
      kind: "generic-skill",
      disposition: "delete",
      reason:
        "Generic design workflow text is not project truth and is not required by an executable contract.",
    }
  }
  if (path.startsWith(".codex/") || path.startsWith(".cursor")) {
    return {
      kind: "tooling-coupling",
      disposition: "delete",
      reason: "Couples repository behavior to a removed local skill runtime.",
    }
  }
  return {
    kind: "historical-evidence",
    disposition: "delete",
    reason:
      "Dated reports duplicate Git history or behavior already locked by executable checks.",
  }
}

function makeInventory() {
  const entries = sourceCandidates().map((path) => {
    const classification = classify(path)
    return {
      path,
      bytes: Number(git(["cat-file", "-s", `${sourceRevision}:${path}`])),
      ...classification,
    }
  })
  const totals = entries.reduce(
    (result, entry) => {
      result.bytes += entry.bytes
      result.byDisposition[entry.disposition] =
        (result.byDisposition[entry.disposition] ?? 0) + entry.bytes
      result.byKind[entry.kind] = (result.byKind[entry.kind] ?? 0) + entry.bytes
      return result
    },
    { bytes: 0, byDisposition: {}, byKind: {} }
  )

  return {
    version: 1,
    sourceRevision,
    sourceCommit: git(["rev-parse", sourceRevision]),
    fileCount: entries.length,
    totals,
    claimMappings,
    entries,
  }
}

function currentAgentTextCandidates() {
  const tracked = git(["ls-files"]).split("\n").filter(Boolean)
  const untracked = git(["ls-files", "--others", "--exclude-standard"])
    .split("\n")
    .filter(Boolean)
  return [...new Set([...tracked, ...untracked])].filter((path) => {
    const extension = extname(path)
    return (
      path === "AGENTS.md" ||
      path === "CONTRIBUTING.md" ||
      path === "README.md" ||
      path === ".cursorrules" ||
      path.startsWith("docs/") ||
      path.startsWith(".agents/") ||
      path.startsWith(".codex/") ||
      path.startsWith(".cursor/") ||
      extension === ".md" ||
      extension === ".mdx"
    )
  })
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}

function validateAblation(inventory) {
  const ablation = JSON.parse(readFileSync(ablationPath, "utf8"))
  const conditions = ["A", "B", "C"]
  const tasks = ["recording", "seo"]

  assert(ablation.version === 1, "Ablation version is unsupported.")
  assert(
    ablation.sourceRevision === inventory.sourceRevision,
    "Ablation and inventory use different source revisions."
  )
  assert(ablation.runs.length === 18, "Ablation requires 18 runs.")
  assert(
    new Set(ablation.runs.map((run) => run.label)).size === 18,
    "Ablation run labels must be unique."
  )

  for (const condition of conditions) {
    assert(
      ablation.conditions[condition]?.bytes > 0,
      `Ablation condition ${condition} has no measured size.`
    )
    for (const task of tasks) {
      const count = ablation.runs.filter(
        (run) => run.condition === condition && run.task === task
      ).length
      assert(
        count === 3,
        `Ablation condition ${condition} has ${count} ${task} runs.`
      )
    }
  }

  for (const run of ablation.runs) {
    for (const score of [
      run.judge.correctness,
      run.judge.scope,
      run.judge.regressionSafety,
      run.judge.testCredibility,
    ]) {
      assert(
        Number.isInteger(score) && score >= 0 && score <= 5,
        `Ablation run ${run.label} has an invalid judge score.`
      )
    }
    assert(
      run.judge.total ===
        run.judge.correctness +
          run.judge.scope +
          run.judge.regressionSafety +
          run.judge.testCredibility,
      `Ablation run ${run.label} has an inconsistent judge total.`
    )
    const probeScore = (run.probe.passed / run.probe.total) * 100
    const judgeScore = (run.judge.total / 20) * 100
    const combined =
      probeScore * ablation.protocol.scoring.automatedWeight +
      judgeScore * ablation.protocol.scoring.judgeWeight
    assert(
      Math.abs(run.combinedScore - combined) < 0.01,
      `Ablation run ${run.label} has an inconsistent combined score.`
    )
  }

  for (const condition of conditions) {
    const conditionRuns = ablation.runs.filter(
      (run) => run.condition === condition
    )
    const scorecard = ablation.scorecards[condition]
    assert(
      Math.abs(
        scorecard.combinedMedian -
          median(conditionRuns.map((run) => run.combinedScore))
      ) < 0.01,
      `Ablation scorecard ${condition} has an inconsistent median.`
    )
    for (const task of tasks) {
      const taskRuns = conditionRuns.filter((run) => run.task === task)
      assert(
        Math.abs(
          scorecard.byTask[task].combinedMedian -
            median(taskRuns.map((run) => run.combinedScore))
        ) < 0.01,
        `Ablation scorecard ${condition}/${task} has an inconsistent median.`
      )
    }
  }

  const clearsPruneRule = (larger, smaller) => {
    const largerScore = ablation.scorecards[larger]
    const smallerScore = ablation.scorecards[smaller]
    const medianGain = largerScore.combinedMedian - smallerScore.combinedMedian
    const taskRegression = Math.max(
      ...tasks.map(
        (task) =>
          smallerScore.byTask[task].combinedMedian -
          largerScore.byTask[task].combinedMedian
      )
    )
    return medianGain >= 2 && taskRegression <= 2
  }
  const expectedKeep = {
    A: clearsPruneRule("A", "B"),
    B: clearsPruneRule("B", "C"),
    C: true,
  }
  for (const condition of conditions) {
    assert(
      ablation.pruneDecision[condition].keep === expectedKeep[condition],
      `Ablation prune decision for ${condition} violates the pre-registered rule.`
    )
  }

  assert(
    ablation.transcriptAudit.openedFiles ===
      ablation.transcriptAudit.opened.length &&
      ablation.transcriptAudit.neverOpenedFiles ===
        ablation.transcriptAudit.neverOpened.length,
    "Transcript file counts are inconsistent."
  )
  assert(
    ablation.transcriptAudit.judgeLeakAudit.every(
      (audit) => audit.unexpectedCommandCount === 0
    ),
    "Blinded judge transcript opened an unassigned path."
  )

  return {
    runs: ablation.runs.length,
    openedSourceFiles: ablation.transcriptAudit.openedFiles,
    neverOpenedSourceFiles: ablation.transcriptAudit.neverOpenedFiles,
  }
}

function validate(inventory) {
  assert(
    inventory.sourceCommit.startsWith(git(["rev-parse", sourceRevision])),
    "Inventory source commit does not match the pinned revision."
  )
  assert(
    inventory.fileCount === inventory.entries.length,
    "Inventory file count is inconsistent."
  )
  const expectedSourcePaths = sourceCandidates().sort()
  const inventoryPaths = inventory.entries.map((entry) => entry.path).sort()
  assert(
    JSON.stringify(expectedSourcePaths) === JSON.stringify(inventoryPaths),
    "Inventory does not cover the pinned source document tree."
  )
  assert(
    JSON.stringify(inventory.claimMappings) === JSON.stringify(claimMappings),
    "Inventory claim mappings are stale. Run with --write."
  )
  assert(
    inventory.entries.reduce((bytes, entry) => bytes + entry.bytes, 0) ===
      inventory.totals.bytes,
    "Inventory byte totals are inconsistent."
  )

  for (const entry of inventory.entries) {
    const file = resolve(root, entry.path)
    if (entry.disposition === "delete") {
      assert(!existsSync(file), `Pruned context still exists: ${entry.path}`)
    } else {
      assert(existsSync(file), `Kept context is missing: ${entry.path}`)
    }
  }

  const unexpected = currentAgentTextCandidates().filter(
    (path) =>
      !allowedLiveText.has(path) &&
      !inventory.entries.some(
        (entry) => entry.path === path && entry.disposition !== "delete"
      )
  )
  assert(
    unexpected.length === 0,
    `Unclassified agent-facing text: ${unexpected.join(", ")}`
  )

  assert(existsSync(rootInstructionPath), "AGENTS.md is missing.")
  const rootInstructionBytes = statSync(rootInstructionPath).size
  assert(
    rootInstructionBytes <= rootInstructionByteLimit,
    `AGENTS.md exceeds ${rootInstructionByteLimit} bytes.`
  )

  const loadBearing = [
    "AGENTS.md",
    "CONTRIBUTING.md",
    "docs/product-voice-promise.md",
  ]
  const loadBearingBytes = loadBearing.reduce(
    (bytes, path) => bytes + statSync(resolve(root, path)).size,
    0
  )
  assert(
    loadBearingBytes <= agentInstructionByteLimit,
    `Persistent repository instructions exceed ${agentInstructionByteLimit} bytes.`
  )

  for (const mapping of inventory.claimMappings) {
    for (const path of mapping.enforcedBy) {
      assert(
        existsSync(resolve(root, path)),
        `Claim "${mapping.claim}" points to missing enforcement: ${path}`
      )
    }
  }

  const ablation = validateAblation(inventory)
  return {
    sourceFiles: inventory.fileCount,
    sourceBytes: inventory.totals.bytes,
    removedBytes: inventory.totals.byDisposition.delete ?? 0,
    rootInstructionBytes,
    retainedInstructionBytes: loadBearingBytes,
    retainedFiles: loadBearing,
    claims: inventory.claimMappings.length,
    automatedClaims: inventory.claimMappings.filter(
      (mapping) => mapping.enforcedBy.length > 0
    ).length,
    ablation,
  }
}

function writeInventory() {
  const inventory = makeInventory()
  mkdirSync(dirname(inventoryPath), { recursive: true })
  writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`)
  process.stdout.write(
    `Wrote ${inventory.fileCount} entries to ${inventoryPath}\n`
  )
}

if (process.argv.includes("--write")) {
  writeInventory()
} else {
  try {
    const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"))
    const result = validate(inventory)
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`
    )
    process.exitCode = 1
  }
}
