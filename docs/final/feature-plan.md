# Feature plan: Close a group (F1)

*Almoatasam A. (`aalkatab`) — CIS 285 final project. Rendered diagrams: [architecture](../../design/final/architecture.png), [data model](../../design/final/data-model.png), [sequence](../../design/final/sequence.png).*

Anyone with the group link can **close** a group, for example when a trip is over and everyone has settled up. While a group is closed its ledger is frozen: the server rejects new, edited or deleted expenses (and changes to the group settings), and every page of the group shows a **Closed** banner. **Reopen group** makes the group editable again.

## 1. Existing system (Part A)

**Architecture** ([`design/final/architecture.puml`](../../design/final/architecture.puml)). Spliit is one Next.js 16 / React 19 application that serves both the UI and the API. Client components in `src/app/groups/[groupId]/` are built from `src/components` and shadcn/ui (`src/components/ui`), with all text from `messages/*.json` through next-intl. They never touch the database: they call typed tRPC hooks from `src/trpc/client.tsx`, which batch requests over HTTP to `/api/trpc/*` with superjson. On the server, `src/app/api/trpc/[trpc]/route.ts` passes each call to `appRouter` (`src/trpc/routers/_app.ts`), which dispatches it to one procedure file under `src/trpc/routers/`. Every procedure validates its input with zod, reusing `src/lib/schemas.ts`, and calls the data-access layer `src/lib/api.ts`. That layer uses the Prisma client from `src/lib/prisma.ts` (generated from `prisma/schema.prisma` into `src/generated/prisma`, connected with the `pg` driver adapter) to query PostgreSQL 17. A few server paths bypass tRPC: page metadata (`layout.tsx` → `cached-functions.ts`), the CSV/JSON export and cron route handlers, and the optional OpenAI server actions.

**Data model** ([`design/final/data-model.puml`](../../design/final/data-model.puml)). There are eight models and three enums. **Group** is the root: deleting it cascades to its **Participant**s, **Expense**s and **Activity** entries. Each Expense belongs to one group, is paid by one Participant (`paidById`, also cascading) and is split through the join table **ExpensePaidFor** (key `expenseId` + `participantId`). Its `shares` are read according to the `SplitMode` enum (EVENLY, BY_SHARES, BY_PERCENTAGE, BY_AMOUNT). Amounts are integers in minor units (cents). Every Expense has one **Category** (`categoryId` NOT NULL, 0 = General), may have **ExpenseDocument** images (detached, not deleted, with the expense) and, when its `RecurrenceRule` is not NONE, one **RecurringExpenseLink** that schedules the next occurrence. **Activity** rows log who did what (`ActivityType`). Their `participantId` and `expenseId` are plain columns, so the history survives deletions. `Group.deleteAt` implements the existing "scheduled deletion" grace period, which this feature imitates.

**Request trace: "add an expense".**

1. `src/app/groups/[groupId]/expenses/create/page.tsx` (server component) renders `CreateExpenseForm` with the flags from `src/lib/featureFlags.ts`.
2. `create-expense-form.tsx` loads the group (`trpc.groups.get.useQuery`) and categories, mints the expense id with `randomId()` (`src/lib/random.ts`) and renders `expense-form.tsx`. There, react-hook-form validates on the client with `zodResolver(expenseFormSchema)` from `src/lib/schemas.ts`, and `submit()` converts amounts with `amountAsMinorUnits` (`src/lib/utils.ts`).
3. `trpc.groups.expenses.create.useMutation()` (`src/trpc/client.tsx`) sends `POST /api/trpc/groups.expenses.create` through `httpBatchLink` with superjson.
4. `src/app/api/trpc/[trpc]/route.ts` (`fetchRequestHandler`) → `appRouter` → `groupsRouter` (`src/trpc/routers/groups/index.ts`) → `groupExpensesRouter` (`expenses/index.ts`) → `createGroupExpenseProcedure` (`expenses/create.procedure.ts`).
5. The procedure's `.input()` validates the payload again on the server: the same `expenseFormSchema`, `groupId: z.string().min(1)`, an optional `participantId` and an optional 21-character `expenseId`. Invalid input fails with `BAD_REQUEST`.
6. `createExpense()` in `src/lib/api.ts` loads the group (`prisma.group.findUnique`, with participants), checks that the payer and every `paidFor` participant belong to it, writes a `CREATE_EXPENSE` activity (`logActivity`), then calls `prisma.expense.create` with nested `paidFor`, `documents` and, if recurring, `recurringExpenseLink`. `src/lib/prisma.ts` runs these as `INSERT`s into `"Activity"`, `"Expense"` and `"ExpensePaidFor"`.
7. `{ expenseId }` comes back; the form invalidates `groups.expenses` and `groups.stats` and navigates to `/groups/[groupId]`. That redirects to the expenses tab, where `expense-list.tsx` refetches `groups.expenses.list`.

## 2. Existing code I will change

| File | What it does today → change |
| --- | --- |
| `prisma/schema.prisma` | Defines all models and enums → add `Group.closedAt DateTime?` and `ActivityType` values `CLOSE_GROUP`, `REOPEN_GROUP`. |
| `prisma/migrations/<timestamp>_add_group_closing/` (new) | Generated by `prisma migrate dev`; existing migrations are untouched. |
| `src/lib/api.ts` | Data access for every procedure → add `closeGroup()`, `reopenGroup()` and `GroupClosedError`; reject writes to a closed group in `createExpense`, `updateExpense`, `deleteExpense` and `updateGroup`; scope `getExpense()` and the expense update/delete to the group; skip closed groups when creating recurring expenses. |
| `src/trpc/routers/groups/close.procedure.ts`, `reopen.procedure.ts` (new); `groups/index.ts` | The two new mutations, registered in the `groups` router. |
| `src/trpc/routers/groups/group-closed-error.ts` (new); `expenses/create.procedure.ts`, `expenses/update.procedure.ts`, `expenses/delete.procedure.ts`, `groups/update.procedure.ts` | The four write mutations → rethrow `GroupClosedError` as `FORBIDDEN` (403) through one shared helper, instead of a generic 500. |
| `src/app/groups/[groupId]/group-header.tsx`; `close-group-button.tsx` (new) | Group name, tabs and Share button on every group page → add the Close group / Reopen group button next to the name. |
| `src/app/groups/[groupId]/layout.client.tsx`; `closed-group-notice.tsx` (new) | Renders header, deletion notice and page → also render the Closed banner. The new file also exports the hook that turns a `FORBIDDEN` answer into a toast. |
| `expenses/create-expense-form.tsx`, `expenses/edit-expense-form.tsx`, `edit/edit-group.tsx` | Call the expense and settings mutations → show the closed-group toast instead of an unhandled error. |
| `src/app/groups/[groupId]/activity/activity-item.tsx` | One sentence per `ActivityType` → add "Group closed/reopened by …". |
| `messages/en-US.json` | English text; other locales fall back to it → new strings. |
| `src/lib/close-group.test.ts`, `src/trpc/routers/groups/close-group.procedure.test.ts` (new) | Jest unit tests for the data layer and for the tRPC procedures, each with its own Prisma mock (`src/lib/api.test.ts` stays as is). |
| `src/scripts/seed-demo.ts` (new), `package.json` | Idempotent `npm run seed:demo`, which `.devcontainer/post-create.sh` runs under `set -e`, so it must never fail on a second run. |

`get.procedure.ts` and `getDetails.procedure.ts` need no change: `getGroup()` returns every column, so `closedAt` reaches the client automatically.

## 3. Requirements

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| FR-01 | Close a group. | **Given** an open group, **when** a user clicks **Close group** and confirms, **then** `Group.closedAt` is set, a `CLOSE_GROUP` activity is logged, every group page shows the **Closed** banner and the button reads **Reopen group**. |
| FR-02 | While closed, the server rejects changes to expenses and settings. | **Given** a closed group, **when** `groups.expenses.create`, `.update`, `.delete` or `groups.update` is called for it, from the UI or straight to the API, **then** the server answers `FORBIDDEN` (403) and writes no expense, participant or activity row. *Unit test:* the `api.ts` function throws `GroupClosedError` and no Prisma write is called. *Manual:* the form shows a "This group is closed" toast. |
| FR-03 | Reopen a group. | **Given** a closed group, **when** a user clicks **Reopen group**, **then** `closedAt` becomes null, a `REOPEN_GROUP` activity is logged, the banner disappears and expenses can be changed again. |
| FR-04 | Close/reopen input is validated, and the calls are idempotent. | **When** `groupId` is empty or over 64 characters, **then** `BAD_REQUEST`; **when** the group does not exist, **then** `NOT_FOUND`. **When** the group is already in the requested state, **then** nothing changes and no second activity is logged. |
| FR-05 | No recurring expenses appear in a closed group. | **Given** a closed group with a recurring expense that is due, **when** expenses are listed (which normally creates due occurrences), **then** no expense is created for that group; the occurrences appear once it is reopened. |

**NFR-01 (compatibility).** Open groups behave exactly as before. The existing Jest suite, `npm run check-types`, `npm run lint` and `npm run check-formatting` (the repository's CI) still pass. The forms behave the same for open groups, so the Playwright specs in `e2e/` are unaffected. The migration only adds a nullable column and two enum values, so existing rows need no backfill: every existing group is open.

**Out of scope.** User accounts or permissions (Spliit has none: anyone with the link can close or reopen, as with every action). Hiding or disabling the add/edit buttons while closed (the banner and the server's toast explain it). Closing automatically or on a schedule. A "Closed" badge in the recent-groups list. Translations other than `en-US`.

## 4. Design

**Database.** `Group.closedAt DateTime?`: `null` = open, a timestamp = closed since then (shown in the banner). Using a timestamp rather than a boolean follows `Group.deleteAt`. `ActivityType` gets `CLOSE_GROUP` and `REOPEN_GROUP`. Migration **`add_group_closing`** (`npx prisma migrate dev --name add_group_closing`) is applied automatically in a new Codespace by `npm ci` → `postinstall` → `prisma migrate deploy`:

```sql
ALTER TYPE "ActivityType" ADD VALUE 'CLOSE_GROUP';
ALTER TYPE "ActivityType" ADD VALUE 'REOPEN_GROUP';
ALTER TABLE "Group" ADD COLUMN "closedAt" TIMESTAMP(3);
```

**API (tRPC).**

| Procedure | Input (zod) | Behaviour |
| --- | --- | --- |
| `groups.close` (new) | `{ groupId: z.string().min(1).max(64), participantId: z.string().max(64).optional() }` (64 as in `groups.list` and `expenses.list`) | `closeGroup()`: one conditional `updateMany({ where: { id, closedAt: null } })`, so a double click or two tabs cannot log twice or move the date. Logs `CLOSE_GROUP` only if a row changed. Returns `{ closedAt }`, or `NOT_FOUND`. |
| `groups.reopen` (new) | same | Mirror image: `where: { id, closedAt: { not: null } }`, sets `null`, logs `REOPEN_GROUP`. |
| `groups.expenses.create/update/delete`, `groups.update` (changed) | unchanged | `api.ts` checks the group right after loading it, before `logActivity` and before any write, and throws `GroupClosedError`. The procedure rethrows it as `TRPCError` `FORBIDDEN`. `getExpense()` now matches `{ id, groupId }`, and update/delete write with `where: { id, groupId }`, so naming another (open) group cannot bypass the check. This also makes `groups.expenses.get` return `NOT_FOUND` for an expense of another group. |
| recurring generation (changed) | — | `createRecurringExpenses()` only selects links with `currentFrameExpense: { group: { closedAt: null } }`, since `RecurringExpenseLink.groupId` is not a relation. |

`src/lib` stays free of tRPC: it throws a plain error, and only the procedures map it to an HTTP status. The client recognises the case by `error.data?.code === 'FORBIDDEN'`.

*Known limitation:* the check runs just before the write and does not lock the group row. A request that has already passed the check when the group is closed, milliseconds later, can still commit. This is accepted because closing is a deliberate, human-paced action.

**UI.** An outline button sits at the right of the title row in `group-header.tsx`: **Close group** (lock icon) opens a confirmation dialog, **Reopen group** acts at once. Both invalidate the group queries, so the page updates without a reload. Under the header, `closed-group-notice.tsx` shows a shadcn `Alert` with the title **Closed** and the line "This group was closed on {date}. Its expenses and settings can't be changed until it is reopened." When a create, edit, delete or settings save comes back `FORBIDDEN`, the form shows a destructive toast and refetches the group, so a group closed from another tab shows its banner too. The Activity tab shows "Group closed by **Alex**." and "Group reopened by **Alex**."

```text
+-------------------------------------------------------------+
| Weekend Trip (Final Demo)                [Reopen group]     |
| [Expenses] [Balances] [Info] [Stats] [Activity] [Settings] [Share]
+-------------------------------------------------------------+
| (lock) Closed                                               |
|   This group was closed on November 24, 2026. Its expenses  |
|   and settings can't be changed until it is reopened.       |
+-------------------------------------------------------------+
| Expenses                                     [Export] [+]   |
|   Dinner downtown       Paid by Alex           $135.00      |
+-------------------------------------------------------------+
```

**Sequence diagram** ([`design/final/sequence.puml`](../../design/final/sequence.puml)): closing (UI → `groups.close` → `closeGroup()` → `UPDATE "Group"` + `INSERT "Activity"`), a create rejected with `FORBIDDEN` before any `INSERT`, and reopening.

## 5. AI review

Before coding, this plan and the three diagrams were reviewed by a different model (Claude Sonnet, in a separate session that read the real code, not my notes). It confirmed the Part A facts (paths, functions, fields, enums, multiplicities) and raised 12 points. Applied:

- `deleteExpense` could be bypassed by naming an open group, so writes are now scoped to `{ id, groupId }`.
- The banner title is exactly **Closed**.
- The check-then-write race is stated as a known limitation, and the check is ordered before `logActivity`.
- The guard uses `if (group.closedAt)`, so existing test fixtures without the field still pass.
- FR-05 was split: settings saves moved into FR-02, and FR-05 now covers only recurring expenses. FR-02 and FR-04 name their unit-testable parts.
- The diagrams were fixed: server actions are partly in `src/components`, a routes → `api.ts` edge was missing, a sequence return skipped the Prisma lifeline, and the reopen flow lacked its `NOT_FOUND` branch.
- The plan was trimmed.

Not applied: the reviewer said no procedure uses a 64-character bound, but `groups.list` and `groups.expenses.list` do. Its suggestion to move the button into the tab row was not taken either, because the title row has more room on phones.

## 6. Test results

Run on 2026-12-10 in the development Codespace (Node 24.22.3, PostgreSQL 17) on branch `feature/aalkatab-final`. Unit tests are in [`src/lib/close-group.test.ts`](../../src/lib/close-group.test.ts) (data layer, 11 tests) and [`src/trpc/routers/groups/close-group.procedure.test.ts`](../../src/trpc/routers/groups/close-group.procedure.test.ts) (tRPC procedures, 6 tests). Jest runs every test in two time-zone projects. Manual checks used the app at port 3000 and `/groups/final-demo`.

| Requirement | Test | Result |
| --- | --- | --- |
| FR-01 Close a group | Unit: "FR-01: closes an open group with one conditional update and logs CLOSE_GROUP"; procedure: "FR-01: returns the closing date of the group". Manual: **Close group** → confirm → `groups.close` 200, **Closed** banner with today's date, button reads **Reopen group**, Activity tab shows "Group closed by Alex". | Pass |
| FR-02 Server rejects changes while closed | Unit: `createExpense`, `updateExpense`, `deleteExpense` and `updateGroup` throw `GroupClosedError` and call no Prisma write; `deleteExpense` only finds and deletes inside the named group. Procedure: `groups.expenses.create`, `groups.expenses.delete` and `groups.update` answer `FORBIDDEN`. Manual: in the closed demo group, create, save, delete and Settings → Save each returned HTTP 403 and showed the "This group is closed" toast. A direct `curl` to `groups.expenses.create`/`.delete` returned 403. Row counts were unchanged afterwards. | Pass |
| FR-03 Reopen a group | Unit: "FR-03: reopens a closed group and logs REOPEN_GROUP". Manual: **Reopen group** → `groups.reopen` 200, banner gone, then a new expense "Snacks" ($12) was created (200) and listed. | Pass |
| FR-04 Validation and idempotency | Procedure: empty and 65-character `groupId` → `BAD_REQUEST`, unknown group → `NOT_FOUND`. Unit: closing a closed group changes nothing and logs no activity; an unknown group returns `null`. Manual `curl`: 400, 400, 404. | Pass |
| FR-05 No recurring expenses while closed | Unit: the recurring query filters `currentFrameExpense: { group: { closedAt: null } }`. Live check on a throwaway group with a daily recurrence two days overdue: while closed, `groups.expenses.list` created nothing (1 expense); after reopening it created the 2 missed occurrences (3 expenses). | Pass |
| NFR-01 Existing features still work | `npm test`: **46 suites, 544 tests passed** (the 510 existing tests plus 17 new tests × 2 projects). `npm run check-types` passed. `npm run lint`: 0 errors, 21 warnings, the same as before the change. `npm run check-formatting` passed. Unit: `createExpense` still creates expenses in an open group. | Pass |
| Demo data (`seed:demo`) | `npm run seed:demo` run twice: both runs exit 0 and leave the same rows (1 closed group, 3 participants, 5 expenses, 13 splits, 6 activities). | Pass |
| Fresh Codespace on `main` (the grading scenario) | A new Codespace was created from `main` after the merge, with no manual setup. Its creation log shows the `add_group_closing` migration applied, `Seeded group "final-demo" (closed) with 3 participants and 5 expenses.` and `Outcome: success`, and `npm run dev` started automatically. The first page load returned HTTP 502 until port 3000 was re-forwarded, as the starter README's Troubleshooting table describes. After that, `/groups/final-demo` showed the **Closed** banner and **Reopen group**; Save on the closed group returned 403 with the toast; reopen and close returned 200. `npm test`: 46 suites, 544 tests passed. `npm run check-types` passed. | Pass |
