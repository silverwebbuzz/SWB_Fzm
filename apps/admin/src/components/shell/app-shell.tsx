'use client';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/common/logo';
import { SessionProvider, useMeQuery } from '@/components/session';
import { Button } from '@/components/ui/button';
import { CommandMenu } from './command-menu';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('shell');
  const me = useMeQuery();
  const [collapsed, setCollapsed] = useState(false);
  const [search, setSearch] = useState(false);

  useEffect(() => setCollapsed(localStorage.getItem('swb.sidebar') === 'collapsed'), []);
  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem('swb.sidebar', c ? 'open' : 'collapsed');
      return !c;
    });
  };

  if (me.isPending) {
    return (
      <div className="flex h-svh items-center justify-center">
        <Logo className="animate-pulse" />
      </div>
    );
  }
  if (me.isError || !me.data) {
    return (
      <div className="flex h-svh flex-col items-center justify-center gap-3">
        <p className="text-sm text-muted-foreground">{t('loadError')}</p>
        <Button variant="outline" onClick={() => me.refetch()}>{t('retry')}</Button>
      </div>
    );
  }

  return (
    <SessionProvider me={me.data}>
      <div className="flex min-h-svh">
        <Sidebar collapsed={collapsed} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onToggleSidebar={toggle} onOpenSearch={() => setSearch(true)} />
          <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">{children}</main>
        </div>
      </div>
      <CommandMenu open={search} onOpenChange={setSearch} />
    </SessionProvider>
  );
}
