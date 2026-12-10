import { GroupClosedError } from '@/lib/api'
import { TRPCError } from '@trpc/server'

/**
 * Rethrows the error `src/lib/api.ts` raises for a change to a closed group as
 * a FORBIDDEN error (HTTP 403), which the client recognizes, instead of an
 * internal server error. Any other error is rethrown unchanged.
 */
export function rethrowGroupClosedAsForbidden(error: unknown): never {
  if (error instanceof GroupClosedError) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: error.message,
      cause: error,
    })
  }
  throw error
}
