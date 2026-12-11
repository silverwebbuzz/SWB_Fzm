'use client';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock, ArrowRight, CalendarOff, CircleCheck, Clock, FilePen, Inbox, ListTodo, MessageSquareWarning, PauseCircle, ScrollText, UserCheck, UserPlus, UserX, Workflow } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/common/page-header';
import { useCan, useMe } from '@/components/session';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/controls';
import { api } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { DashboardSummary } from '@/lib/types';

function Kpi({ label, value, icon: Icon, href }: { label: string; value?: number; icon: React.ComponentType<{ className?: string }>; href?: string }) {
  const body = (
    <Card className="group h-full transition-colors hover:border-foreground">
      <CardContent className="flex items-start justify-between py-5">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          {value === undefined ? <Skeleton className="mt-2 h-9 w-14" /> : <p className="mt-1 text-4xl font-semibold tabular-nums tracking-tight">{value}</p>}
        </div>
        <Icon className="size-5 text-muted-foreground group-hover:text-foreground" />
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default function DashboardPage() {
  const t = useTranslations('dashboard');
  const me = useMe();
  const can = useCan();
  const { relative } = useDates();
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<DashboardSummary>('/dashboard/summary'), enabled: can('dashboard.view') });

  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Dubai' }).format(new Date()));
  const greeting = hour < 12 ? t('morning') : hour < 17 ? t('afternoon') : t('evening');

  return (
    <>
      <PageHeader title={t('greeting', { greeting, name: me.firstName })} description={t('subtitle')} />

      {can('dashboard.view') ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Kpi label={t('activeStaff')} value={data?.staff.active} icon={UserCheck} href={can('users.view') ? '/users?status=ACTIVE' : undefined} />
            <Kpi label={t('invited')} value={data?.staff.invited} icon={UserPlus} href={can('users.view') ? '/users?status=INVITED' : undefined} />
            <Kpi label={t('inactive')} value={data?.staff.inactive} icon={UserX} href={can('users.view') ? '/users?status=INACTIVE' : undefined} />
            <Kpi label={t('onLeave')} value={data?.onLeaveToday.length} icon={CalendarOff} href={can('leaves.view') ? '/leaves?today=1' : undefined} />
            <Kpi label={t('auditToday')} value={data?.auditToday} icon={ScrollText} href={can('audit.view') ? '/audit' : undefined} />
          </div>

          {data?.work ? (
            <section className="mt-6">
              <h2 className="mb-3 text-sm font-semibold text-muted-foreground">{t('workTitle')}</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Kpi label={t('openTasks')} value={data.work.tasks.open} icon={ListTodo} href={can('tasks.work') ? '/tasks?view=team' : undefined} />
                <Kpi label={t('unassignedTasks')} value={data.work.tasks.unassigned} icon={Inbox} href={can('tasks.work') ? '/tasks?view=unassigned' : undefined} />
                <Kpi label={t('overdueTasks')} value={data.work.tasks.overdue} icon={AlarmClock} href={can('tasks.work') ? '/tasks?view=team' : undefined} />
                <Kpi label={t('onHoldTasks')} value={data.work.tasks.onHold} icon={PauseCircle} href={can('tasks.work') ? '/tasks?view=on_hold' : undefined} />
                <Kpi label={t('inProgress')} value={data.work.requests.inProgress} icon={Workflow} href={can('requests.view') ? '/requests?status=IN_PROGRESS' : undefined} />
                <Kpi label={t('needMoreInfo')} value={data.work.requests.needMoreInfo} icon={MessageSquareWarning} href={can('requests.view') ? '/requests?status=NEED_MORE_INFO' : undefined} />
                <Kpi label={t('completedRequests')} value={data.work.requests.completed} icon={CircleCheck} href={can('requests.view') ? '/requests?status=COMPLETED' : undefined} />
                <Kpi label={t('draftRequests')} value={data.work.requests.drafts} icon={FilePen} href={can('requests.view') ? '/requests?status=DRAFT' : undefined} />
              </div>
            </section>
          ) : null}

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>{t('recentActivity')}</CardTitle>
                {can('audit.view') ? (
                  <Link href="/audit" className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">
                    {t('viewAudit')} <ArrowRight className="size-3.5 rtl:rotate-180" />
                  </Link>
                ) : null}
              </CardHeader>
              <CardContent className="p-0">
                {!data ? (
                  <div className="space-y-3 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)}</div>
                ) : data.recentActivity.length ? (
                  <ul className="divide-y">
                    {data.recentActivity.map((a) => (
                      <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{a.summary}</p>
                          <p className="text-xs text-muted-foreground">{a.actorEmail ?? t('system')} · <span className="font-mono">{a.action}</span></p>
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">{relative(a.at)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-5 text-sm text-muted-foreground">{t('noActivity')}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('onLeaveToday')}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {data?.onLeaveToday.length ? (
                  <ul className="divide-y">
                    {data.onLeaveToday.map((l) => (
                      <li key={l.id} className="flex items-center justify-between px-5 py-3 text-sm">
                        <span>{l.name}</span>
                        <span className="text-xs text-muted-foreground">{t(`leaveType.${l.type}`)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-5 text-sm text-muted-foreground">{t('nobodyOnLeave')}</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3.5" />{t('timezone')}</p>
    </>
  );
}
