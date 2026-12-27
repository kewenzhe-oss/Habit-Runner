# Contributing

## Setup

```bash
pnpm install
cp .env.example .env.local
pnpm prisma generate
pnpm prisma migrate deploy
pnpm dev
```

## Before opening a pull request

```bash
pnpm check
pnpm audit --prod
pnpm build
```

`pnpm check` is the local entry point for formatting, types, lint, tests, the
agent-context budget, and SEO/GEO source validation. CI runs the same checks
against PostgreSQL.

When `prisma/schema.prisma` changes, commit the matching PostgreSQL migration
under `prisma/migrations/`. CI applies every migration before running tests.

Use Conventional Commits for commit subjects, for example
`fix: derive habit energy on server`.
