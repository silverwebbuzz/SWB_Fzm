'use client';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMe } from '@/components/session';
import { Checkbox } from '@/components/ui/controls';
import { Skeleton } from '@/components/ui/controls';
import { api } from '@/lib/api';
import type { Role } from '@/lib/types';

export function useRoles(enabled = true) {
  return useQuery({ queryKey: ['roles'], queryFn: () => api<Role[]>('/roles'), enabled });
}

/** Role checkboxes grouped by team. Only super admins may tick Super Admin. */
export function RolePicker({ value, onChange, disabled }: { value: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
  const t = useTranslations('roles');
  const me = useMe();
  const roles = useRoles();
  if (roles.isPending) return <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-5 w-48" />)}</div>;
  if (!roles.data) return null;

  const groups = [...new Set(roles.data.map((r) => r.group))];
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {groups.map((g) => (
        <fieldset key={g}>
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g}</legend>
          <div className="space-y-2">
            {roles.data.filter((r) => r.group === g).map((r) => {
              const locked = disabled || (r.code === 'super_admin' && !me.isSuperAdmin);
              return (
                <label key={r.id} className="flex items-start gap-2.5 text-sm">
                  <Checkbox
                    className="mt-0.5"
                    checked={value.includes(r.id)}
                    disabled={locked}
                    onCheckedChange={(c) => onChange(c ? [...value, r.id] : value.filter((v) => v !== r.id))}
                  />
                  <span>
                    <span className="font-medium">{r.name}</span>
                    {r.description ? <span className="block text-xs text-muted-foreground">{r.description}</span> : null}
                    {r.code === 'super_admin' && !me.isSuperAdmin ? <span className="block text-xs text-muted-foreground">{t('superAdminOnly')}</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
