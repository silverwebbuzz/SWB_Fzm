'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Languages, LogOut, Moon, PanelLeft, Search, Sun, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { avatarUrl, useMe } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api';
import { useDates } from '@/lib/format';
import type { NotificationItem, Page } from '@/lib/types';
import { cn, initials } from '@/lib/utils';

export function useSwitchLocale() {
  const router = useRouter();
  const qc = useQueryClient();
  return async (next: 'en' | 'ar') => {
    document.cookie = `NEXT_LOCALE=${next}; path=/; max-age=31536000; samesite=lax`;
    await api('/me', { method: 'PATCH', json: { locale: next } }).catch(() => undefined);
    await qc.invalidateQueries({ queryKey: ['me'] });
    router.refresh();
  };
}

export async function signOut() {
  const { logoutUrl } = await api<{ logoutUrl: string }>('/auth/logout', { method: 'POST' });
  window.location.href = logoutUrl;
}

function NotificationsBell() {
  const t = useTranslations('notifications');
  const router = useRouter();
  const qc = useQueryClient();
  const { relative } = useDates();
  const { data } = useQuery({
    queryKey: ['notifications', 'bell'],
    queryFn: () => api<Page<NotificationItem> & { unread: number }>('/notifications?pageSize=6'),
    refetchInterval: 30_000,
  });
  const read = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const unread = data?.unread ?? 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={t('title')}>
          <Bell />
          {unread > 0 ? (
            <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{unread > 9 ? '9+' : unread}</span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <span className="text-sm font-semibold">{t('title')}</span>
          <Link href="/notifications" className="text-xs underline underline-offset-4">{t('viewAll')}</Link>
        </div>
        {data?.items.length ? (
          data.items.map((n) => (
            <DropdownMenuItem
              key={n.id}
              className="items-start gap-3 rounded-none border-b px-3 py-2.5 last:border-0"
              onSelect={() => {
                if (!n.readAt) read.mutate(n.id);
                if (n.link) router.push(n.link);
              }}
            >
              <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'border border-muted-foreground/50' : 'bg-foreground')} />
              <span className="min-w-0">
                <span className={cn('block truncate text-sm', !n.readAt && 'font-semibold')}>{n.title}</span>
                <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{relative(n.createdAt)}</span>
              </span>
            </DropdownMenuItem>
          ))
        ) : (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Topbar({ onToggleSidebar, onOpenSearch }: { onToggleSidebar: () => void; onOpenSearch: () => void }) {
  const t = useTranslations('topbar');
  const me = useMe();
  const locale = useLocale();
  const switchLocale = useSwitchLocale();
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
      <Button variant="ghost" size="icon" onClick={onToggleSidebar} aria-label={t('toggleSidebar')}>
        <PanelLeft className="rtl:rotate-180" />
      </Button>
      <button
        onClick={onOpenSearch}
        className="ms-1 flex h-9 w-full max-w-sm items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-muted"
      >
        <Search className="size-4" />
        <span className="flex-1 text-start">{t('search')}</span>
        <kbd className="rounded border bg-background px-1.5 font-mono text-[11px]">⌘K</kbd>
      </button>
      <div className="ms-auto flex items-center gap-1">
        <Button variant="ghost" size="sm" onClick={() => switchLocale(locale === 'ar' ? 'en' : 'ar')} aria-label={t('language')}>
          <Languages />
          <span className="font-medium">{locale === 'ar' ? 'EN' : 'ع'}</span>
        </Button>
        <Button variant="ghost" size="icon" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} aria-label={t('theme')}>
          {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
        </Button>
        <NotificationsBell />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="ms-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t('account')}>
              <Avatar src={avatarUrl(me.avatarFileId)} fallback={initials(me.firstName, me.lastName)} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel>
              <span className="block font-semibold">{me.firstName} {me.lastName}</span>
              <span className="block truncate text-xs text-muted-foreground">{me.email}</span>
              <span className="mt-1 block truncate text-xs text-muted-foreground">{me.roles.map((r) => r.name).join(' · ')}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/profile"><UserRound />{t('profile')}</Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut className="rtl:rotate-180" />{t('signOut')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
