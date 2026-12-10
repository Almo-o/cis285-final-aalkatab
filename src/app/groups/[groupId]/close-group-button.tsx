'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { useActiveUser } from '@/lib/hooks'
import { trpc } from '@/trpc/client'
import { Loader2, Lock, LockOpen } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

type Props = {
  group: { id: string; closedAt: Date | null }
}

export function CloseGroupButton({ group }: Props) {
  const t = useTranslations('CloseGroupButton')
  const { toast } = useToast()
  const activeUserId = useActiveUser(group.id)
  const utils = trpc.useUtils()
  const closeGroup = trpc.groups.close.useMutation()
  const reopenGroup = trpc.groups.reopen.useMutation()
  const [isConfirmOpen, setConfirmOpen] = useState(false)

  const input = {
    groupId: group.id,
    participantId: activeUserId ?? undefined,
  }

  const close = async () => {
    try {
      await closeGroup.mutateAsync(input)
    } catch {
      toast({
        title: t('CloseErrorToast.title'),
        description: t('CloseErrorToast.description'),
        variant: 'destructive',
      })
      return
    }
    await utils.groups.invalidate()
    setConfirmOpen(false)
  }

  const reopen = async () => {
    try {
      await reopenGroup.mutateAsync(input)
    } catch {
      toast({
        title: t('ReopenErrorToast.title'),
        description: t('ReopenErrorToast.description'),
        variant: 'destructive',
      })
      return
    }
    await utils.groups.invalidate()
  }

  if (group.closedAt) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="flex-shrink-0"
        onClick={reopen}
        disabled={reopenGroup.isPending}
      >
        {reopenGroup.isPending ? (
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
        ) : (
          <LockOpen className="w-4 h-4 mr-2" />
        )}
        {t('reopen')}
      </Button>
    )
  }

  return (
    <Dialog open={isConfirmOpen} onOpenChange={setConfirmOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="flex-shrink-0">
          <Lock className="w-4 h-4 mr-2" />
          {t('close')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{t('confirmTitle')}</DialogTitle>
        <DialogDescription>{t('confirmDescription')}</DialogDescription>
        <DialogFooter className="flex flex-col gap-2">
          <Button onClick={close} disabled={closeGroup.isPending}>
            {closeGroup.isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Lock className="w-4 h-4 mr-2" />
            )}
            {t('confirm')}
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">{t('cancel')}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
