'use client';
import { Building2, FileText, HelpCircle, LayoutDashboard, LogOut, Moon, PlusCircle, Receipt, Sun, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Logo } from '@/components/common/logo';
import { SessionProvider, useMe, useMeQuery } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/controls';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api';
import { cn, initials } from '@/lib/utils';
import { LanguageSwitch } from './language-switch';

const NAV = [
  { href: '/dashboard', key: 'dashboard', icon: LayoutDashboard },
  { href: '/apply', key: 'apply', icon: PlusCircle },
  { href: '/requests', key: 'requests', icon: FileText },
  { href: '/companies', key: 'companies', icon: Building2 },
  { href: '/invoices', key: 'invoices', icon: Receipt },
  { href: '/help', key: 'help', icon: HelpCircle },
] as const;

export async function signOut() {
  const { logoutUrl } = await api<{ logoutUrl: string }>('/portal/auth/logout', { method: 'POST' });
  window.location.href = logoutUrl;
}

function AccountMenu() {
  const t = useTranslations('shell');
  const me = useMe();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="ms-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={t('account')}>
          <Avatar fallback={initials(me.firstName, me.lastName)} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <span className="block font-semibold">{me.firstName} {me.lastName}</span>
          <span className="block truncate text-xs text-muted-foreground">{me.email}</span>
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
  );
}

export function PortalShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations('shell');
  const me = useMeQuery();
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();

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
      <div className="flex min-h-svh flex-col">
        <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
            <Link href="/dashboard" aria-label={t('home')}><Logo /></Link>
            <span className="hidden text-sm text-muted-foreground sm:block">{t('portal')}</span>
            <div className="ms-auto flex items-center gap-1">
              <LanguageSwitch signedIn />
              <Button variant="ghost" size="icon" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} aria-label={t('theme')}>
                {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
              </Button>
              <AccountMenu />
            </div>
          </div>
          <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4" aria-label={t('menu')}>
            {NAV.map(({ href, key, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn('-mb-px inline-flex h-10 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors', active ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
                >
                  <Icon className="size-4" />
                  {t(`nav.${key}`)}
                </Link>
              );
            })}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
        <footer className="border-t py-6 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} SWB · {t('footer')}</footer>
      </div>
    </SessionProvider>
  );
}
