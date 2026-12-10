'use client'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useToast } from '@/components/ui/use-toast'
import { formatDate } from '@/lib/utils'
import { trpc } from '@/trpc/client'
import { TRPCClientError } from '@trpc/client'
import { Lock } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCurrentGroup } from './current-group-context'

export const ClosedGroupNotice = () => {
  const { group } = useCurrentGroup()
  const t = useTranslations('ClosedGroupNotice')
  const locale = useLocale()

  if (!group?.closedAt) return null

  return (
    <Alert role="status" className="border-amber-600 dark:border-amber-500">
      <Lock className="w-4 h-4" />
      <AlertTitle>{t('title')}</AlertTitle>
      <AlertDescription>
        {t('description', {
          date: formatDate(group.closedAt, locale, { dateStyle: 'long' }),
        })}
      </AlertDescription>
    </Alert>
  )
}

/**
 * Returns a handler for the errors of the expense and settings mutations. When
 * the server rejected the change because the group is closed, it shows a toast,
 * refreshes the group (it may have been closed from another tab, and then shows
 * its banner) and returns true. Any other error is left to the caller.
 */
export function useGroupClosedErrorHandler() {
  const t = useTranslations('ClosedGroupNotice.ErrorToast')
  const { toast } = useToast()
  const utils = trpc.useUtils()

  return (error: unknown) => {
    if (!(error instanceof TRPCClientError) || error.data?.code !== 'FORBIDDEN')
      return false

    toast({
      title: t('title'),
      description: t('description'),
      variant: 'destructive',
    })
    utils.groups.get.invalidate()
    return true
  }
}
