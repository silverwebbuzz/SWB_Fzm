'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Logo } from '@/components/common/logo';
import { useCan } from '@/components/session';
import { Tooltip } from '@/components/ui/controls';
import { cn } from '@/lib/utils';
import { NAV, navVisible } from './nav';

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const can = useCan();

  return (
    <aside className={cn('sticky top-0 flex h-svh shrink-0 flex-col border-e border-sidebar-border bg-sidebar transition-[width] duration-200', collapsed ? 'w-16' : 'w-64')}>
      <div className={cn('flex h-14 items-center border-b border-sidebar-border', collapsed ? 'justify-center' : 'px-5')}>
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <Logo compact={collapsed} />
          {!collapsed ? <span className="border-s ps-2.5 text-xs font-medium uppercase tracking-widest text-muted-foreground">{t('backOffice')}</span> : null}
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3">
        {NAV.map((section) => {
          const items = section.items.filter((i) => navVisible(i, can));
          if (!items.length) return null;
          return (
            <div key={section.key} className="mb-4">
              {!collapsed ? <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t(`section.${section.key}`)}</p> : <div className="mx-3 mb-2 border-t border-sidebar-border" />}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  const label = t(item.key);
                  const inner = (
                    <span
                      className={cn(
                        'flex h-9 items-center gap-3 rounded-md text-sm transition-colors',
                        collapsed ? 'justify-center' : 'px-3',
                        item.soon ? 'cursor-not-allowed text-muted-foreground/60' : active ? 'bg-primary font-medium text-primary-foreground' : 'text-foreground/80 hover:bg-accent hover:text-foreground',
                      )}
                    >
                      <item.icon className="size-4 shrink-0" />
                      {!collapsed ? <span className="flex-1 truncate">{label}</span> : null}
                      {!collapsed && item.soon ? <span className="rounded border border-dashed border-muted-foreground/40 px-1.5 text-[10px] uppercase">{t('soon')}</span> : null}
                    </span>
                  );
                  const node = item.soon ? <div aria-disabled>{inner}</div> : <Link href={item.href}>{inner}</Link>;
                  return <li key={item.key}>{collapsed ? <Tooltip content={item.soon ? `${label} · ${t('soon')}` : label}>{node}</Tooltip> : node}</li>;
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      {!collapsed ? <p className="border-t border-sidebar-border px-5 py-3 text-[11px] text-muted-foreground">{t('phase')}</p> : null}
    </aside>
  );
}
