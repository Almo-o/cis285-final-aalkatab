import { reopenGroup } from '@/lib/api'
import { baseProcedure } from '@/trpc/init'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'

export const reopenGroupProcedure = baseProcedure
  .input(
    z.object({
      groupId: z.string().min(1).max(64),
      participantId: z.string().max(64).optional(),
    }),
  )
  .mutation(async ({ input: { groupId, participantId } }) => {
    const group = await reopenGroup(groupId, participantId)
    if (!group) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Group not found.' })
    }
    return { closedAt: group.closedAt }
  })
