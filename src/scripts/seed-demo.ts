/**
 * Seeds the `final-demo` group used to try the "Close group" feature: three
 * participants, a few expenses and their activity, with the group already
 * closed, so /groups/final-demo opens on the Closed banner.
 *
 * Idempotent: every run deletes the demo group (its participants, expenses,
 * splits and activity go with it by cascade) and recreates it in a single
 * transaction, so running it again resets the demo instead of duplicating it.
 * .devcontainer/post-create.sh runs it when a Codespace is created.
 *
 * Talks to postgres through `pg` for the same reason as perf/seed.ts: the
 * generated Prisma 7 client is ESM-only and cannot be loaded from the CommonJS
 * context tsx runs scripts in.
 */
import { config } from 'dotenv'
import { Client } from 'pg'

const GROUP_ID = 'final-demo'

// Timestamps are passed as UTC ISO strings: `pg` would serialise a Date in the
// local time zone, and Prisma's TIMESTAMP(3) columns hold UTC.
const GROUP = {
  name: 'Weekend Trip (Final Demo)',
  information:
    'Demo group for the CIS 285 final project feature "Close a group". ' +
    'It starts closed: try to add, edit or delete an expense, then use ' +
    'Reopen group in the header and try again.',
  currency: '$',
  currencyCode: 'USD',
  createdAt: '2026-11-20T15:00:00.000Z',
  closedAt: '2026-11-24T18:00:00.000Z',
  closedBy: 'final-demo-alex',
}

const PARTICIPANTS = [
  { id: 'final-demo-alex', name: 'Alex' },
  { id: 'final-demo-jordan', name: 'Jordan' },
  { id: 'final-demo-sam', name: 'Sam' },
]
const EVERYONE = PARTICIPANTS.map(({ id }) => id)

// Amounts are in cents. Category ids come from the categories migration
// (1 = Payment, 8 = Dining Out, 9 = Groceries, 31 = Gas/Fuel, 32 = Hotel).
const EXPENSES = [
  {
    id: 'final-demo-cabin',
    title: 'Cabin rental',
    amount: 45000,
    categoryId: 32,
    paidBy: 'final-demo-alex',
    paidFor: EVERYONE,
    isReimbursement: false,
    expenseDate: '2026-11-21',
    createdAt: '2026-11-21T10:00:00.000Z',
  },
  {
    id: 'final-demo-groceries',
    title: 'Groceries',
    amount: 9630,
    categoryId: 9,
    paidBy: 'final-demo-jordan',
    paidFor: EVERYONE,
    isReimbursement: false,
    expenseDate: '2026-11-21',
    createdAt: '2026-11-21T12:30:00.000Z',
  },
  {
    id: 'final-demo-gas',
    title: 'Gas',
    amount: 6000,
    categoryId: 31,
    paidBy: 'final-demo-sam',
    paidFor: EVERYONE,
    isReimbursement: false,
    expenseDate: '2026-11-22',
    createdAt: '2026-11-22T09:15:00.000Z',
  },
  {
    id: 'final-demo-dinner',
    title: 'Dinner downtown',
    amount: 13500,
    categoryId: 8,
    paidBy: 'final-demo-alex',
    paidFor: EVERYONE,
    isReimbursement: false,
    expenseDate: '2026-11-22',
    createdAt: '2026-11-22T21:00:00.000Z',
  },
  {
    id: 'final-demo-payback',
    title: 'Jordan paid Alex back',
    amount: 10000,
    categoryId: 1,
    paidBy: 'final-demo-jordan',
    paidFor: ['final-demo-alex'],
    isReimbursement: true,
    expenseDate: '2026-11-23',
    createdAt: '2026-11-23T16:45:00.000Z',
  },
]

async function main() {
  config({ quiet: true })
  const connectionString =
    process.env.POSTGRES_PRISMA_URL ?? process.env.POSTGRES_URL_NON_POOLING
  if (!connectionString) {
    throw new Error('POSTGRES_PRISMA_URL is not set (see .env.example).')
  }

  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('BEGIN')
    await client.query('DELETE FROM "Group" WHERE id = $1', [GROUP_ID])

    await client.query(
      `INSERT INTO "Group" (id, name, information, currency, "currencyCode", "createdAt", "closedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        GROUP_ID,
        GROUP.name,
        GROUP.information,
        GROUP.currency,
        GROUP.currencyCode,
        GROUP.createdAt,
        GROUP.closedAt,
      ],
    )

    for (const { id, name } of PARTICIPANTS) {
      await client.query(
        'INSERT INTO "Participant" (id, name, "groupId") VALUES ($1, $2, $3)',
        [id, name, GROUP_ID],
      )
    }

    for (const expense of EXPENSES) {
      await client.query(
        `INSERT INTO "Expense" (id, "groupId", "expenseDate", title, "categoryId", amount,
           "paidById", "isReimbursement", "splitMode", "createdAt", "recurrenceRule")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'EVENLY', $9, 'NONE')`,
        [
          expense.id,
          GROUP_ID,
          expense.expenseDate,
          expense.title,
          expense.categoryId,
          expense.amount,
          expense.paidBy,
          expense.isReimbursement,
          expense.createdAt,
        ],
      )
      // An even split stores 100 shares per participant, like the expense form.
      for (const participantId of expense.paidFor) {
        await client.query(
          'INSERT INTO "ExpensePaidFor" ("expenseId", "participantId", shares) VALUES ($1, $2, 100)',
          [expense.id, participantId],
        )
      }
      await client.query(
        `INSERT INTO "Activity" (id, "groupId", time, "activityType", "participantId", "expenseId", data)
         VALUES ($1, $2, $3, 'CREATE_EXPENSE', $4, $5, $6)`,
        [
          `${expense.id}-created`,
          GROUP_ID,
          expense.createdAt,
          expense.paidBy,
          expense.id,
          expense.title,
        ],
      )
    }

    await client.query(
      `INSERT INTO "Activity" (id, "groupId", time, "activityType", "participantId")
       VALUES ($1, $2, $3, 'CLOSE_GROUP', $4)`,
      [`${GROUP_ID}-closed`, GROUP_ID, GROUP.closedAt, GROUP.closedBy],
    )

    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }

  console.log(
    `Seeded group "${GROUP_ID}" (closed) with ${PARTICIPANTS.length} participants and ${EXPENSES.length} expenses.`,
  )
}

main().catch((error) => {
  console.error('Seeding the demo group failed:', error)
  process.exit(1)
})
