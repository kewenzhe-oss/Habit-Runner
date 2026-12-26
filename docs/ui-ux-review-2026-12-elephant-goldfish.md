# Habit Runner UI/UX Review and Post-Record Interaction Specification

- Status: implementation candidate under final verification
- Review model: Elephant-Goldfish (repository inspection, independent critique,
  failure-mode testing, and live browser verification)
- Scope: recording and undo interactions, dashboard stability, persistence
  consistency, localization, motion, and accessibility
- Date: 2026-12-27

## 1. User Problem

Recording a habit should feel like adding information to the current row. It
should not feel like the page moved the user somewhere else. The previous
interaction mixed optimistic state, completed sections, modal focus return, and
a second full-dashboard request. A successful save could therefore reorder
routine rows, move the viewport, delay confirmation, or return focus to the
document body.

Measured habits had a separate problem. Choosing a low-energy recommendation
could silently record the full target even though the user had not reviewed the
actual amount.

## 2. Interaction Contract

### Measured habits

1. The record control opens the sheet without sending a request.
2. A new record starts with an empty amount. Save is disabled until the amount
   is valid or the user explicitly selects Rest.
3. Save applies the authoritative server result to the existing row.
4. The sheet closes immediately after persistence. A background dashboard
   refresh may update derived metrics, but it cannot hold the sheet open.
5. Success haptic, toast, and the polite live-region message occur after
   persistence. The existing row order and spatial position remain stable.
6. A user may intentionally dismiss a slow save. Persistence continues, the
   idempotency key is retained, and a later result cannot close a newer sheet.
7. The sheet captures the check-in revision it hydrated. If a background
   refresh exposes a newer revision while the sheet is open, Save is disabled,
   the draft is retained, and the user must explicitly load the latest record.
   Old form values can therefore never be paired with a newer expected revision.
8. A stale revision refreshes first, waits for the refreshed DOM, then closes
   and restores focus to the same record control, the same row, or the routine
   section.

### Binary habits

1. The circular control remains a one-tap completion action.
2. If the saved record has notes, a rest reason, a changed amount, or other
   detail, the same control opens the log for review. The sheet provides the
   explicit Remove action. This keeps one-tap completion for simple records and
   avoids destructive ambiguity for detailed records.
3. The row is patched in place. Success flight and haptic run after persistence.
4. A stale conflict refreshes before focus is reconciled.

### Quit habits and tasks

- Quit-habit Yes/No controls keep concise visible copy while each accessible
  name includes the habit title and the meaning of the choice.
- Task completion remains optimistic, but completed tasks retain their position
  while the action is pending.
- A just-completed task remains in the visible task group until the next page
  visit. The group count includes the rows actually visible, so a completed row
  cannot remain while the heading reports that it has disappeared.
- Undo and retry actions have at least a 44 CSS-pixel target.

### Dashboard hierarchy

- Routine rows remain in one stable order. Completed rows do not move to a
  separate section during a recording session.
- At 320px, secondary icon actions preserve title width, priority chips move out
  of the title line, and titles may occupy two lines. Controls retain a
  44×44px minimum target.
- Category filters change visible habit and task rows. They do not change the
  Today compass denominator, which always represents the full Today routine set.
- Low-energy filtering is announced through a persistent polite live region,
  including visible and hidden counts.
- Daily Fuel follows the action list so the first actionable routine stays above
  the mobile fold.

## 3. Persistence Contract

### Request identity

- Every check-in mutation sends the displayed `date` explicitly. The server
  rejects a write if that date is no longer the user’s current dashboard date.
- Every habit check-in request sends a client idempotency key.
- Every dashboard and detail-page task status request sends the currently
  displayed date, item status, item `updatedAt`, and the current completion
  revision. The PATCH transaction rejects a stale item or task occurrence.
- Task completion and reopening use the same receipt table and 24-hour replay
  window as check-ins. An archived task cannot be reopened through its stale
  status control.
- Existing records send both `expectedCheckInId` and `expectedVersion`.
  Timestamp compare-and-swap remains a compatibility path for records without a
  version.
- Creation without a prior record revision is allowed. Blind overwrites and
  deletes are rejected when a record already exists.
- Retries with the same operation, item, date, payload, and expected revision
  reuse the same idempotency key.
- DELETE requests include `date`, `expectedCheckInId`, and the expected version
  or timestamp.

### Response and reconciliation

- Every successful mutation returns the authoritative check-in, its `date`,
  `version`, `updatedAt`, and optional streak summary.
- Task completion also returns the authoritative item status, `updatedAt`, and
  the current task check-in identity.
- `useDashboardItems` compares `todayCheckIn.version` before any timestamp.
  Timestamps are only the fallback for records without a version.
- A background refresh cannot replace a committed patch with an older check-in
  version, even when both records share the same millisecond timestamp.
- If a concurrent write changes the version before streak calculation, streak
  values are omitted from the response and the background refresh supplies the
  consistent dashboard snapshot.
- If the server date no longer matches the displayed date, the write returns
  `DATE_CHANGED`. The dashboard refreshes without moving a pending save to the
  previous day. The record sheet preserves the draft for review and a second
  confirmation.

### Conflict taxonomy

Check-in writes return a machine-readable `code` for HTTP 409 responses:

| Code | Meaning | Client behavior |
| --- | --- | --- |
| `STALE_REVISION` | Another update superseded the expected revision | Refresh, wait for DOM commit, close, restore safe focus |
| `DATE_CHANGED` | The displayed dashboard date is no longer today | Refresh the day context; preserve record-sheet input for review |
| `IDEMPOTENCY_CONFLICT` | Key reused with a different request, expired, or corrupt | Keep the sheet open and request a fresh operation |
| `IDEMPOTENCY_IN_PROGRESS` | The original request has not committed a replayable result | Keep the sheet open and tell the user to retry shortly |
| `ITEM_NOT_EDITABLE` | Archived or unsupported item type | Keep the sheet open and explain that the item cannot be edited |

Only `STALE_REVISION` triggers the close-and-refresh path.

### Version ownership

- The Prisma default for `CheckIn.version` is 1.
- Check-in identity is also part of compare-and-swap, so deleting and recreating
  a row cannot make an old tab’s version 1 request valid again.
- Habit, quit-habit, and TODO check-in creates assign version 1.
- Updates increment the version atomically.
- Migration and backup writers assign version 1 for new imported rows and
  increment existing rows when overwriting them.
- The version migration backfills version 0 rows and adds a database check for
  `version >= 1`.
- Idempotency receipts are retained for 24 hours and cleaned during later
  mutations.

## 4. Exact Implementation Map

### Dashboard interaction and presentation

- `components/dashboard/habit-list.tsx`
- `components/dashboard/habit-list-sections.tsx`
- `components/dashboard/habit-item.tsx`
- `components/dashboard/record-action-modal.tsx`
- `components/dashboard/today-compass-card.tsx`
- `components/dashboard/weekly-progress-strip.tsx`
- `components/dashboard/daily-fuel.tsx`
- `components/dashboard/quick-add-habit-modal.tsx`
- `components/dashboard/category-manager-modal.tsx`
- `components/dashboard/orb-flight-layer.tsx`
- `components/layout/app-layout.tsx`
- `components/layout/localized-app-shell.tsx`
- `components/ui/dialog.tsx`
- `components/ui/toast.tsx`
- `components/ui/toaster.tsx`
- `components/ui/use-toast.ts`
- `components/history/*`
- `app/globals.css`

### Persistence and API

- `hooks/use-dashboard-items.ts`
- `lib/api/checkin.ts`
- `lib/api/checkin-error.ts`
- `lib/api/client-mutation-id.ts`
- `lib/api/fetch.ts`
- `lib/domain/checkin.ts`
- `lib/domain/dashboard.ts`
- `app/api/items/[itemId]/checkin/route.ts`
- `app/api/items/[itemId]/quit-status/route.ts`
- `app/api/items/[itemId]/todo-status/route.ts`
- `lib/api/migration.ts`
- `lib/api/data-sync.ts`
- `prisma/schema.prisma`
- `prisma/migrations/20261227000000_add_check_in_mutations/`
- `prisma/migrations/20261227001000_add_check_in_mutation_results/`
- `prisma/migrations/20261227002000_add_check_in_version/`
- `prisma/migrations/20261227003000_expand_check_in_mutation_operations/`

### Locale and tests

- `lib/i18n/*`
- `messages/zh/*`
- `messages/en/*`
- `__tests__/dashboard/*`
- `__tests__/domain/*`
- `__tests__/api/*`
- `__tests__/i18n/*`
- `__tests__/history/*`

## 5. Rejected Alternatives

| Alternative | Why it was rejected |
| --- | --- |
| Keep completed routines in a separate section | Preserves a tidy archive but violates spatial continuity while the user is working through Today |
| Always use pessimistic updates | Prevents optimistic movement but adds visible latency to every tap |
| Let a successful save wait for a full dashboard refresh | Duplicates authoritative mutation data and lets unrelated network latency hold the sheet open |
| Lock the sheet until a slow save settles | Protects the pending operation but removes user control; the retained mutation and idempotency key make safe background persistence practical |
| Treat every 409 as a cross-tab conflict | Shows misleading recovery for archived items and idempotency failures |
| Restore focus before refreshing a stale row | The refreshed DOM can remove or replace the target after focus has already moved |
| Re-enable moving completed routines only on desktop | Produces two spatial models and makes responsive changes feel unpredictable |
| Keep a separate contextual paragraph for next intent | Adds a line and changes row height exactly when the save completes |
| Make detailed binary records one-click undo | Too easy to erase notes or rest context; review-then-remove is recoverable and explicit |

## 6. Failure and Risk Register

| Risk | Mitigation | Verification |
| --- | --- | --- |
| Two tabs update the same row | Check-in identity plus version compare-and-swap and `STALE_REVISION` recovery | Two-tab browser QA; identity/version unit tests |
| Old refresh overwrites a committed save | Version-first client reconciliation ledger | Equal-timestamp/different-version regression test |
| Focus target disappears after refresh | Refresh first, then row and section fallbacks | Conflict focus tests and live browser QA |
| Network drops after the server commits | Stable idempotency key and replay receipts | Retry tests |
| Key reused for a different payload | Fingerprint validation and explicit conflict code | API conflict tests |
| Receipt storage grows indefinitely | 24-hour retention with cleanup on mutation | Prisma data inspection |
| Midnight rollover changes the server day | Server-side current-date enforcement, `DATE_CHANGED`, and draft-preserving refresh | Route date-boundary tests and record-sheet preservation test |
| Streak read sees a newer write | Omit streaks when the check-in version changes during calculation | Concurrent-write test |
| Background refresh fails after save | Save remains successful; toast offers Retry | Delayed/failed refresh test |
| Locale switch leaves stale nested `lang` | Client-localized shell and live localized Toaster | Locale switching tests |
| Long custom unit overlaps amount | Grid-constrained unit suffix with truncation | 320px visual QA |
| An open draft survives a background refresh with a newer revision | Revision is frozen at open; explicit Load latest is required before Save | Component rerender test and live two-view QA |
| A target or unit changes while the sheet is open | Goal-affecting item fields are part of the frozen revision; Load latest rebases the draft | Target-change component test |
| Midnight arrives while a draft is open | The next-day revision is rebound without replacing the draft; the change is announced | Rollover component test |
| A stale TODO occurrence ID shares the same date as a replacement | Explicit IDs must match; date matching is restricted to the exact legacy monthly synthetic ID | TODO route conflict test |
| A stale task tab reopens a newer or archived task | Item and occurrence CAS inside a receipt-backed transaction | API tests and dashboard QA |
| A task appears complete but remains in the active count | Visible rows and displayed count share one pending group | Responsive component test |
| Mobile titles collapse under utility buttons | Icon-only secondary actions and two-line titles below `sm` | 320px visual QA |
| User requests reduced motion | Global suppression of nonessential animation and transitions | CSS and browser motion emulation |
| History day target is too small | 44x44 CSS-pixel target | Responsive browser QA |
| Category filtering appears to change progress | Global compass denominator and filtering live announcement | Dashboard tests and live QA |

## 7. Deliberate Limitations

- There is no persistent offline outbox. Requests are retried during the current
  operation, not after a full browser restart.
- Item create and delete operations do not auto-replay after connectivity
  returns.
- Backup restore keeps merge/skip semantics and remains one transaction.
- Both locale dictionaries remain in the client bundle.
- Legacy freeform action text remains verbatim. Generated prefixes and built-in
  rest reasons are localized when rendered, while structured amount metadata is
  always reconstructed in the active locale.
- Idempotency receipts live for 24 hours.
- Task check-ins intentionally remain inline after completion until the next
  page visit; this preserves spatial continuity while the user finishes a batch.
- Direct API callers must send a check-in identity and revision to overwrite or
  delete an existing record.
- Older direct task PATCH callers that omit item/check-in revisions retain the
  compatibility path. The shipped dashboard and detail UI always send them.

## 8. Acceptance and Verification

1. At 320x720, 390x844, and 1280x720, the page has no horizontal overflow and
   record controls remain operable.
2. Measured habit selection opens the sheet without a POST.
3. Empty amount disables Save; Rest saves `actualAmount: 0`.
4. Measured, Rest, binary, undo, and stale-conflict flows preserve row order,
   row height, and scroll position when visible membership is unchanged.
5. Success closes the sheet before the background dashboard refresh completes.
6. Escape, close, success, and conflicted close restore focus without scrolling.
7. A stale two-tab save refreshes the latest amount before close and leaves focus
   in the same row or a stable fallback.
8. Light/dark and English/Simplified Chinese pass the same flows.
9. TypeScript, Jest, ESLint, Prettier, Prisma validation/migration checks, the
   production build, and live browser QA pass.
