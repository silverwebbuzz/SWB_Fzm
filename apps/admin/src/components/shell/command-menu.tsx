'use client';
import { Command } from 'cmdk';
import { CalendarPlus, Languages, LogOut, Moon, ShieldPlus, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useCan } from '@/components/session';
import { NAV, navVisible } from './nav';
import { signOut, useSwitchLocale } from './topbar';

/** ⌘K / Ctrl+K: jump to any screen or run a common action. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations();
  const router = useRouter();
  const can = useCan();
  const locale = useLocale();
  const switchLocale = useSwitchLocale();
  const { resolvedTheme, setTheme } = useTheme();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };
  const item = 'flex cursor-default items-center gap-3 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground [&_svg]:size-4';
  const group = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground';

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <DialogPrimitive.Content className="fixed top-[15%] left-1/2 z-50 w-full max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-2xl">
          <DialogPrimitive.Title className="sr-only">{t('command.title')}</DialogPrimitive.Title>
          <Command loop>
            <Command.Input autoFocus placeholder={t('command.placeholder')} className="h-12 w-full border-b bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground" />
            <Command.List className="max-h-96 overflow-y-auto p-2">
              <Command.Empty className="py-8 text-center text-sm text-muted-foreground">{t('command.empty')}</Command.Empty>
              <Command.Group heading={t('command.goTo')} className={group}>
                {NAV.flatMap((s) => s.items)
                  .filter((i) => !i.soon && navVisible(i, can))
                  .map((i) => (
                    <Command.Item key={i.key} value={`go ${t(`nav.${i.key}`)}`} onSelect={() => run(() => router.push(i.href))} className={item}>
                      <i.icon />
                      {t(`nav.${i.key}`)}
                    </Command.Item>
                  ))}
              </Command.Group>
              <Command.Group heading={t('command.actions')} className={group}>
                {can('users.create') ? (
                  <Command.Item value="invite staff user" onSelect={() => run(() => router.push('/users/new'))} className={item}><UserPlus />{t('users.invite')}</Command.Item>
                ) : null}
                {can('roles.manage') ? (
                  <Command.Item value="new role" onSelect={() => run(() => router.push('/roles/new'))} className={item}><ShieldPlus />{t('roles.new')}</Command.Item>
                ) : null}
                {can('leaves.manage') ? (
                  <Command.Item value="add leave" onSelect={() => run(() => router.push('/leaves?add=1'))} className={item}><CalendarPlus />{t('leaves.add')}</Command.Item>
                ) : null}
                <Command.Item value="toggle theme dark light" onSelect={() => run(() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'))} className={item}><Moon />{t('topbar.theme')}</Command.Item>
                <Command.Item value="language arabic english" onSelect={() => run(() => void switchLocale(locale === 'ar' ? 'en' : 'ar'))} className={item}><Languages />{t('topbar.language')}</Command.Item>
                <Command.Item value="sign out logout" onSelect={() => run(() => void signOut())} className={item}><LogOut />{t('topbar.signOut')}</Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
