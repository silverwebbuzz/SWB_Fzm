'use client';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { PublicFrame } from '@/components/shell/public-frame';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function VerifyEntryPage() {
  const t = useTranslations('verify');
  const router = useRouter();
  const [code, setCode] = useState('');
  return (
    <PublicFrame>
      <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t('entryBody')}</p>
      <form className="mt-6 flex max-w-md items-end gap-2" onSubmit={(e) => { e.preventDefault(); const c = code.trim().toUpperCase(); if (c) router.push(`/verify/${encodeURIComponent(c)}`); }}>
        <Field label={t('code')} htmlFor="vcode" className="flex-1"><Input id="vcode" value={code} maxLength={20} autoCapitalize="characters" className="font-mono uppercase" onChange={(e) => setCode(e.target.value)} /></Field>
        <Button type="submit">{t('check')}</Button>
      </form>
    </PublicFrame>
  );
}
