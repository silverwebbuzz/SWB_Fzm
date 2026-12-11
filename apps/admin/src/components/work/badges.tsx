'use client';
import { AlarmClock, Clock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { useDates } from '@/lib/format';
import type { RequestStatus, TaskStatus } from '@/lib/types';

/** Black-and-white status language: filled = needs action/active, outline = done, dashed = waiting, muted = closed. */
export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const t = useTranslations('work.requestStatus');
  const variant = ({ DRAFT: 'dashed', IN_PROGRESS: 'default', NEED_MORE_INFO: 'dashed', COMPLETED: 'outline', REJECTED: 'muted', CANCELLED: 'muted' } as const)[status];
  return <Badge variant={variant} className={status === 'CANCELLED' ? 'line-through decoration-1' : undefined}>{t(status)}</Badge>;
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const t = useTranslations('work.taskStatus');
  const variant = ({ OPEN: 'default', ON_HOLD: 'dashed', COMPLETED: 'outline', CANCELLED: 'muted' } as const)[status];
  return <Badge variant={variant}>{t(status)}</Badge>;
}

/** Due date with an overdue marker. */
export function Due({ dueAt, done }: { dueAt: string | null; done?: boolean }) {
  const t = useTranslations('work');
  const { dateTime, relative } = useDates();
  if (!dueAt) return <span className="text-muted-foreground">—</span>;
  const overdue = !done && Date.parse(dueAt) < Date.now();
  return (
    <span className="inline-flex flex-col">
      {overdue ? <Badge className="gap-1"><AlarmClock />{t('overdue')}</Badge> : <span className="inline-flex items-center gap-1 text-sm"><Clock className="size-3.5" />{relative(dueAt)}</span>}
      <span className="text-xs text-muted-foreground">{dateTime(dueAt)}</span>
    </span>
  );
}
