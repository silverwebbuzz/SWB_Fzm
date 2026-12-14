'use client';
import { useQuery } from '@tanstack/react-query';
import { Check, Languages, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Field } from '@/components/common/field';
import { FileInput } from '@/components/common/file-input';
import { Input, Textarea } from '@/components/ui/input';
import { api, qs } from '@/lib/api';
import { useFormat } from '@/lib/format';
import type { NameTranslation, OfficeType } from '@/lib/types';
import { OFFICE_TYPES } from '@/lib/types';
import { useDebounced } from '@/lib/use-debounce';
import { useWizard } from '../context';
import { Fields, StepErrors, StepFooter } from '../step-footer';
import { ChoiceCards, InfoNote, Section, YesNo } from '../ui';

/** Live check of one proposed name (format, restricted words, taken). */
function NameCheck({ name, language }: { name: string; language: 'EN' | 'AR' }) {
  const t = useTranslations('wizard.company');
  const term = useDebounced(name.trim(), 500);
  const q = useQuery({ queryKey: ['name-check', language, term], queryFn: () => api<{ available: boolean; problem: string | null }>(`/portal/names/check${qs({ name: term, language })}`), enabled: term.length >= 3, staleTime: 60_000 });
  if (term.length < 3 || !q.data) return null;
  return q.data.available
    ? <p className="mt-1.5 flex items-center gap-1 text-xs"><Check className="size-3.5" />{t('available')}</p>
    : <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-destructive"><X className="size-3.5" />{q.data.problem}</p>;
}

/** Step 3: the company's name (reserved, or preferred names with a translation), share capital and office. */
export function CompanyStep() {
  const t = useTranslations('wizard.company');
  const to = useTranslations('wizard.office');
  const w = useWizard();
  const { aed } = useFormat();
  const rules = w.catalog.rules;
  const c = w.app.data.company;
  const count = rules.preferredNames;
  const [reserved, setReserved] = useState<boolean | undefined>(rules.allowReservedName ? c?.useReservedName : false);
  const [reservedName, setReservedName] = useState(c?.reservedName ?? '');
  const [reservationFileId, setReservationFileId] = useState(c?.reservationFileId);
  const [language, setLanguage] = useState<'EN' | 'AR' | undefined>(c?.language);
  const [names, setNames] = useState<string[]>(Array.from({ length: count }, (_, i) => c?.names[i] ?? ''));
  const [translation, setTranslation] = useState<NameTranslation | undefined>(c?.translation && rules.translationMethods.includes(c.translation) ? c.translation : undefined);
  const [translatedName, setTranslatedName] = useState(c?.translatedName ?? '');
  const [capital, setCapital] = useState(String(c?.shareCapital ?? 10000));
  const [shares, setShares] = useState(String(c?.shareCount ?? 10));
  const [officeType, setOfficeType] = useState<OfficeType | undefined>(c?.officeType);
  const [email, setEmail] = useState(c?.email ?? '');
  const [phone, setPhone] = useState(c?.phone ?? '');
  const [address, setAddress] = useState(c?.address ?? '');
  const cap = Number(capital), cnt = Number(shares);
  const shareValue = cap > 0 && cnt > 0 && cap % cnt === 0 ? cap / cnt : null;
  const e = w.errors;
  const ar = language === 'AR';
  let n = 1;

  const submit = (exit: boolean) => void w.save({
    useReservedName: reserved ?? undefined,
    reservedName: reserved ? reservedName.trim() || undefined : undefined,
    reservationFileId: reserved ? reservationFileId : undefined,
    language: reserved ? undefined : language,
    names: reserved ? [] : names.map((x) => x.trim()),
    translation: reserved ? undefined : translation,
    translatedName: !reserved && translation === 'OWN' ? translatedName.trim() || undefined : undefined,
    shareCapital: Number.isFinite(cap) ? cap : 0, shareCount: Number.isFinite(cnt) ? cnt : 0,
    officeType, email: email.trim(), phone: phone.trim(), address: address.trim() || undefined,
  }, { exit });

  return (
    <form onSubmit={(ev) => ev.preventDefault()}>
      <StepErrors keys={['_']} />
      <Fields className="min-w-0 space-y-8">
        {rules.allowReservedName ? (
          <Section n={n++} title={t('reservedQuestion')} error={e.useReservedName}>
            <YesNo label={t('reservedQuestion')} value={reserved} onChange={setReserved} invalid={!!e.useReservedName} />
            <InfoNote>{t('reservedNote')}</InfoNote>
          </Section>
        ) : null}

        {reserved ? (
          <Section n={n++} title={t('reservedTitle')}>
            <Field label={t('reservedName')} htmlFor="reserved-name" error={e.reservedName} className="max-w-xl">
              <Input id="reserved-name" value={reservedName} maxLength={100} aria-invalid={!!e.reservedName} onChange={(ev) => setReservedName(ev.target.value)} />
              {!e.reservedName ? <NameCheck name={reservedName} language="EN" /> : null}
            </Field>
            <Field label={t('reservationFile')} htmlFor="reservation-file" error={e.reservationFileId} hint={t('reservationFileHint')} className="max-w-xl">
              <FileInput id="reservation-file" value={reservationFileId} invalid={!!e.reservationFileId} onChange={setReservationFileId} />
            </Field>
          </Section>
        ) : reserved === false ? (
          <>
            <Section n={n++} title={t('languageTitle')} error={e.language}>
              <ChoiceCards
                label={t('languageTitle')} value={language} onChange={setLanguage} columns={4} invalid={!!e.language}
                options={(['EN', 'AR'] as const).map((l) => ({ value: l, title: t(`language.${l}`), icon: <Languages className="size-5" /> }))}
              />
              <InfoNote>{t('namesNote', { count })}</InfoNote>
            </Section>

            {language ? (
              <Section n={n++} title={t('namesTitle', { language: t(`language.${language}`) })}>
                <div className="max-w-xl space-y-4">
                  {names.map((x, i) => (
                    <Field key={i} label={t('name', { n: i + 1 })} htmlFor={`name-${i}`} error={e[`names.${i}`]}>
                      <Input id={`name-${i}`} dir={ar ? 'rtl' : 'ltr'} value={x} maxLength={100} aria-invalid={!!e[`names.${i}`]} onChange={(ev) => setNames(names.map((y, j) => (j === i ? ev.target.value : y)))} />
                      {!e[`names.${i}`] ? <NameCheck name={x} language={language} /> : null}
                    </Field>
                  ))}
                </div>
              </Section>
            ) : null}

            {language ? (
              <Section n={n++} title={t('translationTitle')} hint={t('translationHint', { language: t(`language.${ar ? 'EN' : 'AR'}`) })} error={e.translation}>
                <ChoiceCards
                  label={t('translationTitle')} value={translation} onChange={setTranslation} invalid={!!e.translation}
                  options={rules.translationMethods.map((m) => ({ value: m, title: t(`translation.${m}.title`), body: t(`translation.${m}.body`) }))}
                />
                {translation === 'OWN' ? (
                  <Field label={t('translatedName', { language: t(`language.${ar ? 'EN' : 'AR'}`) })} htmlFor="translated" error={e.translatedName} className="max-w-xl">
                    <Input id="translated" dir={ar ? 'ltr' : 'rtl'} value={translatedName} maxLength={120} aria-invalid={!!e.translatedName} onChange={(ev) => setTranslatedName(ev.target.value)} />
                  </Field>
                ) : null}
              </Section>
            ) : null}
          </>
        ) : null}

        <Section n={n++} title={t('capitalTitle')} hint={t('capitalHint')}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('capital')} htmlFor="capital" error={e.shareCapital}>
              <Input id="capital" type="number" inputMode="numeric" min={1000} step={1} value={capital} aria-invalid={!!e.shareCapital} onChange={(ev) => setCapital(ev.target.value)} />
            </Field>
            <Field label={t('count')} htmlFor="count" error={e.shareCount}>
              <Input id="count" type="number" inputMode="numeric" min={1} step={1} value={shares} aria-invalid={!!e.shareCount} onChange={(ev) => setShares(ev.target.value)} />
            </Field>
            <Field label={t('value')}>
              <p className="flex h-9 items-center text-sm tabular-nums">{shareValue !== null ? aed(shareValue) : t('valueUneven')}</p>
            </Field>
          </div>
        </Section>

        <Section n={n++} title={to('title')} hint={to('hint')} error={e.officeType && to('chooseType')}>
          <ChoiceCards
            label={to('type')} value={officeType} onChange={setOfficeType} invalid={!!e.officeType}
            options={OFFICE_TYPES.map((k) => ({ value: k, title: to(`types.${k}.title`), body: to(`types.${k}.body`) }))}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={to('email')} htmlFor="o-email" error={e.email}>
              <Input id="o-email" type="email" autoComplete="email" value={email} aria-invalid={!!e.email} onChange={(ev) => setEmail(ev.target.value)} />
            </Field>
            <Field label={to('phone')} htmlFor="o-phone" error={e.phone}>
              <Input id="o-phone" type="tel" autoComplete="tel" value={phone} placeholder="+971 50 000 0000" aria-invalid={!!e.phone} onChange={(ev) => setPhone(ev.target.value)} />
            </Field>
          </div>
          <Field label={to('address')} htmlFor="o-address" error={e.address} hint={to('addressHint')}>
            <Textarea id="o-address" value={address} maxLength={300} onChange={(ev) => setAddress(ev.target.value)} />
          </Field>
        </Section>
      </Fields>
      <StepFooter onSave={submit} />
    </form>
  );
}
