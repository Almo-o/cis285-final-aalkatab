import {
  closeGroup,
  createExpense,
  deleteExpense,
  getGroupExpenses,
  GroupClosedError,
  reopenGroup,
  updateExpense,
  updateGroup,
} from './api'
import { prisma } from './prisma'
import { ExpenseFormValues, GroupFormValues } from './schemas'

jest.mock('./prisma', () => ({
  prisma: {
    activity: { create: jest.fn() },
    expense: {
      create: jest.fn(),
      delete: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    group: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    recurringExpenseLink: { findMany: jest.fn() },
  },
}))

let mockIdCount = 0
jest.mock('./random', () => ({
  randomId: () => `random-id-${++mockIdCount}`,
}))

const openGroup = {
  id: 'group-1',
  name: 'Weekend trip',
  closedAt: null,
  participants: [
    { id: 'alex', name: 'Alex', groupId: 'group-1' },
    { id: 'sam', name: 'Sam', groupId: 'group-1' },
  ],
}
const closedGroup = {
  ...openGroup,
  closedAt: new Date('2026-11-24T18:00:00.000Z'),
}

const expenseFormValues = {
  expenseDate: new Date(Date.UTC(2026, 10, 20)),
  title: 'Dinner',
  category: 0,
  amount: 3000,
  paidBy: 'alex',
  paidFor: [
    { participant: 'alex', shares: 100 },
    { participant: 'sam', shares: 100 },
  ],
  splitMode: 'EVENLY',
  saveDefaultSplittingOptions: false,
  isReimbursement: false,
  documents: [],
  notes: '',
  recurrenceRule: 'NONE',
} as unknown as ExpenseFormValues

const existingExpense = {
  id: 'expense-1',
  groupId: 'group-1',
  title: 'Dinner',
  expenseDate: new Date(Date.UTC(2026, 10, 20)),
  recurrenceRule: 'NONE',
  paidFor: [],
  documents: [],
  recurringExpenseLink: null,
}

function givenGroup(group: typeof openGroup | typeof closedGroup | null) {
  jest.mocked(prisma.group.findUnique).mockResolvedValue(group as never)
}

beforeEach(() => jest.clearAllMocks())

describe('closeGroup and reopenGroup', () => {
  it('FR-01: closes an open group with one conditional update and logs CLOSE_GROUP', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 1 })
    givenGroup(closedGroup)

    const group = await closeGroup('group-1', 'alex')

    expect(prisma.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'group-1', closedAt: null },
      data: { closedAt: expect.any(Date) },
    })
    expect(prisma.activity.create).toHaveBeenCalledTimes(1)
    expect(prisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        groupId: 'group-1',
        activityType: 'CLOSE_GROUP',
        participantId: 'alex',
      }),
    })
    expect(group?.closedAt).toEqual(closedGroup.closedAt)
  })

  it('FR-04: closing a group that is already closed changes nothing and logs no activity', async () => {
    // The conditional update matches no row: closedAt is already set.
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
    givenGroup(closedGroup)

    const group = await closeGroup('group-1', 'alex')

    expect(prisma.activity.create).not.toHaveBeenCalled()
    expect(group?.closedAt).toEqual(closedGroup.closedAt)
  })

  it('FR-04: returns null for a group that does not exist, so the procedure answers NOT_FOUND', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
    givenGroup(null)

    await expect(closeGroup('missing-group')).resolves.toBeNull()
    await expect(reopenGroup('missing-group')).resolves.toBeNull()
    expect(prisma.activity.create).not.toHaveBeenCalled()
  })

  it('FR-03: reopens a closed group and logs REOPEN_GROUP', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 1 })
    givenGroup(openGroup)

    const group = await reopenGroup('group-1', 'sam')

    expect(prisma.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'group-1', closedAt: { not: null } },
      data: { closedAt: null },
    })
    expect(prisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        groupId: 'group-1',
        activityType: 'REOPEN_GROUP',
        participantId: 'sam',
      }),
    })
    expect(group?.closedAt).toBeNull()
  })
})

describe('changes to a closed group are rejected (FR-02)', () => {
  it('createExpense throws GroupClosedError and writes nothing', async () => {
    givenGroup(closedGroup)

    await expect(
      createExpense(expenseFormValues, 'group-1', 'alex'),
    ).rejects.toThrow(GroupClosedError)
    expect(prisma.expense.create).not.toHaveBeenCalled()
    expect(prisma.activity.create).not.toHaveBeenCalled()
  })

  it('createExpense still creates the expense in an open group (NFR-01)', async () => {
    givenGroup(openGroup)
    jest
      .mocked(prisma.expense.create)
      .mockResolvedValue({ id: 'expense-2' } as never)

    const expense = await createExpense(
      expenseFormValues,
      'group-1',
      'alex',
      'expense-2',
    )

    expect(expense.id).toBe('expense-2')
    expect(prisma.expense.create).toHaveBeenCalledTimes(1)
    expect(prisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ activityType: 'CREATE_EXPENSE' }),
    })
  })

  it('updateExpense throws GroupClosedError and does not update', async () => {
    givenGroup(closedGroup)
    jest
      .mocked(prisma.expense.findUnique)
      .mockResolvedValue(existingExpense as never)

    await expect(
      updateExpense('group-1', 'expense-1', expenseFormValues, 'alex'),
    ).rejects.toThrow(GroupClosedError)
    expect(prisma.expense.update).not.toHaveBeenCalled()
    expect(prisma.activity.create).not.toHaveBeenCalled()
  })

  it('deleteExpense throws GroupClosedError and keeps the expense', async () => {
    givenGroup(closedGroup)
    jest
      .mocked(prisma.expense.findUnique)
      .mockResolvedValue(existingExpense as never)

    await expect(deleteExpense('group-1', 'expense-1', 'alex')).rejects.toThrow(
      GroupClosedError,
    )
    expect(prisma.expense.delete).not.toHaveBeenCalled()
    expect(prisma.activity.create).not.toHaveBeenCalled()
  })

  it('deleteExpense only finds and deletes the expense inside the named group', async () => {
    givenGroup(openGroup)
    // An expense of another (closed) group is not found through this group.
    jest.mocked(prisma.expense.findUnique).mockResolvedValue(null)

    await expect(
      deleteExpense('group-1', 'expense-of-another-group'),
    ).rejects.toThrow('Invalid expense ID')
    expect(prisma.expense.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'expense-of-another-group', groupId: 'group-1' },
      }),
    )
    expect(prisma.expense.delete).not.toHaveBeenCalled()

    jest
      .mocked(prisma.expense.findUnique)
      .mockResolvedValue(existingExpense as never)
    await deleteExpense('group-1', 'expense-1')
    expect(prisma.expense.delete).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'expense-1', groupId: 'group-1' },
      }),
    )
  })

  it('updateGroup throws GroupClosedError, since removing participants would delete their expenses', async () => {
    givenGroup(closedGroup)
    const groupFormValues = {
      name: 'Renamed trip',
      currency: '$',
      currencyCode: 'USD',
      participants: [{ id: 'alex', name: 'Alex' }],
    } as GroupFormValues

    await expect(
      updateGroup('group-1', groupFormValues, 'alex'),
    ).rejects.toThrow(GroupClosedError)
    expect(prisma.group.update).not.toHaveBeenCalled()
    expect(prisma.activity.create).not.toHaveBeenCalled()
  })
})

describe('recurring expenses (FR-05)', () => {
  it('only creates due recurring expenses for groups that are not closed', async () => {
    jest.mocked(prisma.recurringExpenseLink.findMany).mockResolvedValue([])
    jest.mocked(prisma.expense.findMany).mockResolvedValue([])

    await getGroupExpenses('group-1')

    expect(prisma.recurringExpenseLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          currentFrameExpense: { group: { closedAt: null } },
        }),
      }),
    )
  })
})
