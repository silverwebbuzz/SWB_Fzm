'use client';
import { useQuery } from '@tanstack/react-query';
import { AlarmClock, ArrowRight, Ban, CalendarClock, CalendarOff, CircleCheck, Clock, FilePen, Inbox, ListTodo, MessageSquareWarning, PauseCircle, ScrollText, UserCheck, UserPlus, UserX, Workflow, Zap } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCan, useMe } from '@/components/session';
import { Due } from '@/components/work/badges';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/controls';
import { api } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { DashboardSummary, TaskRow, WorkOverview } from '@/lib/types';
import { fullName } from '@/lib/utils';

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

function WelcomeBanner({ greeting, name, counts }: { greeting: string; name: string; counts: WorkOverview['counts'] | undefined }) {
  const t = useTranslations('dashboard');
  const stats = counts
    ? [
        { label: t('myTasks'), value: counts.mine, href: '/tasks?view=mine' },
        { label: t('tasksOnHold'), value: counts.onHold, href: '/tasks?view=on_hold' },
        { label: t('teamTasks'), value: counts.team, href: '/tasks?view=team' },
        { label: t('myOverdue'), value: counts.overdue, href: '/tasks?view=mine' },
      ]
    : [];
  return (
    <section className="mb-6 flex flex-col gap-6 rounded-xl bg-primary px-6 py-6 text-primary-foreground md:flex-row md:items-center md:justify-between">
      <div>
        <p className="text-sm opacity-70">{greeting}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{t('hello', { name })}</h1>
        <p className="mt-1 text-sm opacity-70">{t('subtitle')}</p>
      </div>
      {stats.length ? (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-primary-foreground/30 sm:grid-cols-4">
          {stats.map((x) => (
            <Link key={x.label} href={x.href} className="bg-primary px-4 py-3 outline-none transition-colors hover:bg-primary-foreground/10 focus-visible:ring-2 focus-visible:ring-primary-foreground">
              <dt className="text-xs opacity-70">{x.label}</dt>
              <dd className="text-3xl font-semibold tabular-nums">{x.value}</dd>
            </Link>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

function OpenTasks({ tasks, loading }: { tasks: TaskRow[]; loading: boolean }) {
  const t = useTranslations('dashboard');
  const tw = useTranslations('work');
  return (
    <Card className="lg:col-span-2">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{t('openTasksTitle')}</CardTitle>
        <Link href="/tasks?view=team" className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">{t('viewAll')} <ArrowRight className="size-3.5 rtl:rotate-180" /></Link>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? <div className="space-y-3 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)}</div> : tasks.length ? (
          <Table>
            <TableHeader><TableRow><TableHead>{t('col.task')}</TableHead><TableHead>{t('col.applicant')}</TableHead><TableHead>{t('col.due')}</TableHead><TableHead>{t('col.assignee')}</TableHead></TableRow></TableHeader>
            <TableBody>
              {tasks.map((x) => (
                <TableRow key={x.id}>
                  <TableCell><Link href={`/requests/${x.request.id}`} className="font-medium underline-offset-4 hover:underline">{x.name}</Link><p className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">{x.request.number}{x.request.fastTrack ? <Badge className="h-4 px-1.5 font-sans text-[10px]"><Zap className="size-2.5" />{tw('fastTrackBadge')}</Badge> : null}</p></TableCell>
                  <TableCell><p className="max-w-48 truncate">{x.request.applicantName}</p><p className="max-w-48 truncate text-xs text-muted-foreground">{x.request.service.name}</p></TableCell>
                  <TableCell><Due dueAt={x.dueAt} /></TableCell>
                  <TableCell>{x.assignee ? fullName(x.assignee) : <Badge variant="dashed">{t('unassigned')}</Badge>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : <p className="p-5 text-sm text-muted-foreground">{t('noOpenTasks')}</p>}
      </CardContent>
    </Card>
  );
}

function TeamActivity({ items, loading }: { items: WorkOverview['activity']; loading: boolean }) {
  const t = useTranslations('dashboard');
  const { relative } = useDates();
  return (
    <Card>
      <CardHeader><CardTitle>{t('teamActivity')}</CardTitle></CardHeader>
      <CardContent className="p-0">
        {loading ? <div className="space-y-3 p-5">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)}</div> : items.length ? (
          <ol className="divide-y">
            {items.map((a) => (
              <li key={a.id} className="px-5 py-3">
                <p className="line-clamp-2 text-sm">{a.summary}</p>
                <p className="text-xs text-muted-foreground">
                  <Link href={`/requests/${a.request.id}`} className="font-mono underline-offset-4 hover:underline">{a.request.number}</Link> · {a.actorName ?? t('system')} · {relative(a.at)}
                </p>
              </li>
            ))}
          </ol>
        ) : <p className="p-5 text-sm text-muted-foreground">{t('noTeamActivity')}</p>}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const t = useTranslations('dashboard');
  const me = useMe();
  const can = useCan();
  const { relative } = useDates();
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<DashboardSummary>('/dashboard/summary'), enabled: can('dashboard.view') });
  const works = can('tasks.work') || can('tasks.manage') || can('requests.view');
  const overview = useQuery({ queryKey: ['work-overview'], queryFn: () => api<WorkOverview>('/tasks/overview'), enabled: works, refetchInterval: 60_000 });

  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Dubai' }).format(new Date()));
  const greeting = hour < 12 ? t('morning') : hour < 17 ? t('afternoon') : t('evening');

  return (
    <>
      <WelcomeBanner greeting={greeting} name={me.firstName} counts={overview.data?.counts} />

      {works ? (
        <div className="mb-6 grid items-start gap-6 lg:grid-cols-3">
          {can('tasks.work') || can('tasks.manage') ? <OpenTasks tasks={overview.data?.openTasks ?? []} loading={overview.isPending} /> : null}
          <TeamActivity items={overview.data?.activity ?? []} loading={overview.isPending} />
        </div>
      ) : null}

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
                <Kpi label={t('tasksOnHold')} value={data.work.tasks.onHold} icon={PauseCircle} href={can('tasks.work') ? '/tasks?view=on_hold' : undefined} />
                <Kpi label={t('inProgress')} value={data.work.requests.inProgress} icon={Workflow} href={can('requests.view') ? '/requests?status=IN_PROGRESS' : undefined} />
                <Kpi label={t('needMoreInfo')} value={data.work.requests.needMoreInfo} icon={MessageSquareWarning} href={can('requests.view') ? '/requests?status=NEED_MORE_INFO' : undefined} />
                <Kpi label={t('completedRequests')} value={data.work.requests.completed} icon={CircleCheck} href={can('requests.view') ? '/requests?status=COMPLETED' : undefined} />
                <Kpi label={t('draftRequests')} value={data.work.requests.drafts} icon={FilePen} href={can('requests.view') ? '/requests?status=DRAFT' : undefined} />
                <Kpi label={t('futureTasks')} value={data.work.tasks.future} icon={CalendarClock} href={can('tasks.work') ? '/tasks?view=future' : undefined} />
                <Kpi label={t('fastTracked')} value={data.work.fastTracked} icon={Zap} />
                <Kpi label={t('cancellationsPending')} value={data.work.cancellationsPending} icon={Ban} href={can('requests.cancel') ? '/cancellations' : undefined} />
              </div>
              {data.work.queues.length ? (
                <Card className="mt-4">
                  <CardHeader><CardTitle>{t('teamTasksByQueue')}</CardTitle></CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t('queue')}</TableHead>
                            <TableHead className="text-end">{t('openTasks')}</TableHead>
                            <TableHead className="text-end">{t('unassignedTasks')}</TableHead>
                            <TableHead className="text-end">{t('overdueTasks')}</TableHead>
                            <TableHead className="text-end">{t('tasksOnHold')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.work.queues.map((q) => (
                            <TableRow key={q.id}>
                              <TableCell className="font-medium">{q.name}</TableCell>
                              <TableCell className="text-end tabular-nums">{q.open}</TableCell>
                              <TableCell className="text-end tabular-nums">{q.unassigned}</TableCell>
                              <TableCell className={`text-end tabular-nums ${q.overdue ? 'font-semibold' : ''}`}>{q.overdue}</TableCell>
                              <TableCell className="text-end tabular-nums">{q.onHold}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              ) : null}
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
