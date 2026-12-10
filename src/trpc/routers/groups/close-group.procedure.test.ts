import { prisma } from '@/lib/prisma'
import { createTRPCRouter } from '@/trpc/init'
import { closeGroupProcedure } from '@/trpc/routers/groups/close.procedure'
import { groupExpensesRouter } from '@/trpc/routers/groups/expenses'
import { reopenGroupProcedure } from '@/trpc/routers/groups/reopen.procedure'
import { updateGroupProcedure } from '@/trpc/routers/groups/update.procedure'

// Relative paths: jest.mock() does not go through the `@/` alias.
jest.mock('../../../lib/prisma', () => ({
  prisma: {
    activity: { create: jest.fn() },
    expense: {
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    group: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  },
}))
jest.mock('../../../lib/random', () => ({ randomId: () => 'random-id' }))
// superjson is ESM-only, which Jest cannot load. The server-side caller below
// never serialises anything, so src/trpc/init.ts only needs a stand-in.
jest.mock('superjson', () => ({
  __esModule: true,
  default: {
    registerCustom: jest.fn(),
    serialize: (value: unknown) => ({ json: value }),
    deserialize: ({ json }: { json: unknown }) => json,
  },
}))

// The real procedures, input validation and data layer, with only Prisma
// mocked: these calls go through the same code as an HTTP request.
const caller = createTRPCRouter({
  close: closeGroupProcedure,
  reopen: reopenGroupProcedure,
  update: updateGroupProcedure,
  expenses: groupExpensesRouter,
}).createCaller({})

const closedGroup = {
  id: 'group-1',
  name: 'Weekend trip',
  closedAt: new Date('2026-11-24T18:00:00.000Z'),
  participants: [
    { id: 'alex', name: 'Alex', groupId: 'group-1' },
    { id: 'sam', name: 'Sam', groupId: 'group-1' },
  ],
}

const expenseFormValues = {
  expenseDate: '2026-11-20',
  title: 'Dinner',
  category: 0,
  amount: 3000,
  paidBy: 'alex',
  paidFor: [
    { participant: 'alex', shares: '1' },
    { participant: 'sam', shares: '1' },
  ],
  splitMode: 'EVENLY' as const,
  saveDefaultSplittingOptions: false,
  isReimbursement: false,
  documents: [],
  notes: '',
  recurrenceRule: 'NONE' as const,
}

beforeEach(() => jest.clearAllMocks())

describe('groups.close and groups.reopen', () => {
  it('FR-04: rejects an empty or oversized group id with BAD_REQUEST before touching the database', async () => {
    await expect(caller.close({ groupId: '' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    })
    await expect(
      caller.reopen({ groupId: 'x'.repeat(65) }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    expect(prisma.group.updateMany).not.toHaveBeenCalled()
  })

  it('FR-04: answers NOT_FOUND for a group that does not exist', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
    jest.mocked(prisma.group.findUnique).mockResolvedValue(null)

    await expect(caller.close({ groupId: 'missing' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('FR-01: returns the closing date of the group', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 1 })
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expect(
      caller.close({ groupId: 'group-1', participantId: 'alex' }),
    ).resolves.toEqual({ closedAt: closedGroup.closedAt })
  })
})

describe('writes to a closed group answer FORBIDDEN (FR-02)', () => {
  beforeEach(() => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)
  })

  it('groups.expenses.create', async () => {
    await expect(
      caller.expenses.create({ groupId: 'group-1', expenseFormValues }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(prisma.expense.create).not.toHaveBeenCalled()
  })

  it('groups.expenses.delete', async () => {
    await expect(
      caller.expenses.delete({ groupId: 'group-1', expenseId: 'expense-1' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(prisma.expense.delete).not.toHaveBeenCalled()
  })

  it('groups.update', async () => {
    await expect(
      caller.update({
        groupId: 'group-1',
        groupFormValues: {
          name: 'Renamed trip',
          currency: '$',
          currencyCode: 'USD',
          participants: [{ id: 'alex', name: 'Alex' }],
        },
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(prisma.group.update).not.toHaveBeenCalled()
  })
})
