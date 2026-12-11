'use client';
import { CopyPlus, Rocket, Save, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDates } from '@/lib/format';
import type { DefinitionStatus } from '@/lib/types';
import { VersionBadge } from './create-dialog';

/** Version switcher and draft actions shared by the form and process builders. */
export function VersionBar({
  versions, selectedId, onSelect, canManage, dirty, busy, onSave, onPublish, onNewDraft, onDiscard, publishBlocked,
}: {
  versions: { id: string; version: number; status: DefinitionStatus; publishedAt: string | null }[];
  selectedId: string;
  onSelect: (id: string) => void;
  canManage: boolean;
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
  onPublish: () => void;
  onNewDraft: () => void;
  onDiscard: () => void;
  publishBlocked?: boolean;
}) {
  const t = useTranslations('config');
  const { date } = useDates();
  const [confirm, setConfirm] = useState<'publish' | 'discard' | null>(null);
  const selected = versions.find((v) => v.id === selectedId);
  const hasDraft = versions.some((v) => v.status === 'DRAFT');
  const isDraft = selected?.status === 'DRAFT';
  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <Select value={selectedId} onValueChange={onSelect}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            {versions.map((v) => <SelectItem key={v.id} value={v.id}>{t('versionN', { n: v.version })} · {t(`versionStatus.${v.status}`)}{v.publishedAt ? ` · ${date(v.publishedAt)}` : ''}</SelectItem>)}
          </SelectContent>
        </Select>
        {selected ? <VersionBadge status={selected.status} /> : null}
        {!isDraft ? <span className="text-xs text-muted-foreground">{t('readOnlyVersion')}</span> : dirty ? <span className="text-xs font-semibold">{t('unsaved')}</span> : null}
      </div>
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          {isDraft ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setConfirm('discard')} disabled={busy || versions.length === 1}><Trash2 />{t('discardDraft')}</Button>
              <Button variant="outline" size="sm" onClick={onSave} disabled={busy || !dirty}><Save />{t('saveDraft')}</Button>
              <Button size="sm" onClick={() => setConfirm('publish')} disabled={busy || publishBlocked}><Rocket />{t('publish')}</Button>
            </>
          ) : !hasDraft ? (
            <Button size="sm" variant="outline" onClick={onNewDraft} disabled={busy}><CopyPlus />{t('newDraft')}</Button>
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'publish' ? t('publishTitle', { n: selected?.version ?? 0 }) : t('discardTitle')}
        description={confirm === 'publish' ? (dirty ? t('publishBodyDirty') : t('publishBody')) : t('discardBody')}
        confirmLabel={confirm === 'publish' ? t('publish') : t('discardDraft')}
        cancelLabel={t('cancel')}
        busy={busy}
        onConfirm={() => { const c = confirm; setConfirm(null); if (c === 'publish') onPublish(); else onDiscard(); }}
      />
    </div>
  );
}
