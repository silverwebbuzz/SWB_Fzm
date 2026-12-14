'use client';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { useDates } from '@/lib/format';
import type { CompanyDetail, CompanyPersonRow, FileRef } from '@/lib/types';
import { CompanyStatusBadge } from './registry-badges';

const personName = (p: CompanyPersonRow) => (p.kind === 'CORPORATE' ? p.corporateName ?? '' : `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim());

function FileLink({ f, label }: { f: FileRef | null; label: string }) {
  if (!f) return null;
  return <a href={`/api/files/${f.id}/content`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4"><FileText className="size-3.5" />{label}</a>;
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words">{v === null || v === undefined || v === '' ? '—' : v}</dd></>
);

/** The company as the applicant described it: what staff check at each formation stage (names, people and KYC files, activities). */
export function CompanySummary({ c, link }: { c: CompanyDetail; link?: boolean }) {
  const t = useTranslations('registry');
  const fmt = useFormatter();
  const { date } = useDates();
  const b = c.details?.business;
  return (
    <div className="space-y-6 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        {link ? <Link href={`/companies/${c.id}`} className="text-base font-semibold underline-offset-4 hover:underline">{c.name}</Link> : null}
        <CompanyStatusBadge status={c.status} />
        {c.licenceNumber ? <span className="font-mono text-xs">{c.licenceNumber}</span> : null}
        <Badge variant="outline">{t(`formationType.${c.formationType}`)}</Badge>
      </div>
      <dl className="grid grid-cols-[160px_1fr] gap-x-4 gap-y-1.5">
        {c.naming?.reserved ? (
          <Row k={t('reservedName')} v={<span className="flex flex-wrap items-center gap-3">{c.naming.reservedName}<FileLink f={c.naming.reservationFile ?? null} label={t('reservationFile')} /></span>} />
        ) : (
          <Row k={t('proposedNames')} v={<ol className="list-decimal ps-4">{c.proposedNames.map((n) => <li key={n} dir="auto">{n}</li>)}</ol>} />
        )}
        {c.naming && !c.naming.reserved ? (
          <Row k={t('naming')} v={t('namingValue', { language: t(`nameLanguage.${c.naming.language ?? 'EN'}`), translation: t(`nameTranslation.${c.naming.translation ?? 'DIRECT'}`) })} />
        ) : null}
        {c.nameAr ? <Row k={t('nameAr')} v={<span dir="rtl">{c.nameAr}</span>} /> : null}
        <Row k={t('legalForm')} v={c.legalForm} />
        <Row k={t('package')} v={c.package} />
        <Row k={t('capital')} v={c.shareCapital ? t('capitalValue', { capital: fmt.number(Number(c.shareCapital)), shares: fmt.number(c.shareCount ?? 0) }) : null} />
        <Row k={t('visas')} v={t('visasValue', { requested: c.visasRequested, quota: c.visaQuota })} />
        <Row k={t('card')} v={c.establishmentCard ? t('yes') : t('no')} />
        <Row k={t('office')} v={c.officeType ? t(`officeType.${c.officeType}`) : null} />
        <Row k={t('contact')} v={[c.email, c.phone].filter(Boolean).join(' · ')} />
        {c.issueDate ? <Row k={t('validity')} v={`${date(c.issueDate)} – ${c.expiryDate ? date(c.expiryDate) : ''}`} /> : null}
      </dl>

      <div>
        <p className="mb-2 font-semibold">{t('activities')}</p>
        <ul className="divide-y rounded-md border">
          {c.activities.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span>{a.name} <span className="font-mono text-xs text-muted-foreground">{a.code}</span></span>
              <span className="flex gap-1">{a.isPrimary ? <Badge>{t('primary')}</Badge> : null}{a.riskLevel ? <Badge variant="outline">{t(`riskLevel.${a.riskLevel}`)}</Badge> : null}</span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="mb-2 font-semibold">{t('people')}</p>
        <ul className="space-y-2">
          {c.people.map((p) => (
            <li key={p.id} className="rounded-md border px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{personName(p)}</span>
                {p.roles.map((r) => <Badge key={r} variant="outline">{t(`role.${r}`)}</Badge>)}
                {p.sharePercent ? <span className="text-xs">{p.sharePercent}%</span> : null}
              </div>
              {p.details?.fullNameAr ? <p className="mt-0.5 text-xs" dir="rtl">{p.details.fullNameAr}</p> : null}
              <p className="mt-1 text-xs text-muted-foreground">
                {[p.country, p.kind === 'INDIVIDUAL' && p.dateOfBirth ? t('born', { date: date(p.dateOfBirth) }) : null,
                  p.placeOfBirth ? t('bornIn', { place: p.placeOfBirth }) : null,
                  p.passportNumber ? t('passport', { number: p.passportNumber, expiry: p.passportExpiry ? date(p.passportExpiry) : '' }) : null,
                  p.passportCountry || p.details?.passportIssuePlace ? t('passportIssued', { place: [p.details?.passportIssuePlace, p.passportCountry].filter(Boolean).join(', '), date: p.details?.passportIssueDate ? date(p.details.passportIssueDate) : '—' }) : null,
                  p.registrationNumber ? t('registration', { number: p.registrationNumber }) : null,
                  p.through ? t('through', { name: p.through }) : null, p.email, p.phone].filter(Boolean).join(' · ')}
              </p>
              {p.details?.address ? <p className="mt-0.5 text-xs text-muted-foreground">{[p.details.address, p.details.city, p.addressCountry].filter(Boolean).join(', ')}</p> : null}
              {p.kind === 'INDIVIDUAL' && p.details?.visitedUae !== undefined ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[t(p.details.visitedUae ? 'visitedYes' : 'visitedNo'), t(p.details.hasResidenceVisa ? 'visaYes' : 'visaNo'), t(p.details.insideUae ? 'insideYes' : 'insideNo')].join(' · ')}
                </p>
              ) : null}
              <div className="mt-1 flex flex-wrap gap-3 text-xs">
                <FileLink f={p.files.passport} label={t('passportFile')} />
                <FileLink f={p.files.passportSpecial ?? null} label={t('passportSpecialFile')} />
                <FileLink f={p.files.photo} label={t('photoFile')} />
                <FileLink f={p.files.coi} label={t('coiFile')} />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {c.remarks ? (
        <div>
          <p className="mb-2 font-semibold">{t('remarks')}</p>
          <p className="whitespace-pre-wrap">{c.remarks}</p>
        </div>
      ) : null}

      {b ? (
        <div>
          <p className="mb-2 font-semibold">{t('business')}</p>
          <p className="whitespace-pre-wrap">{b.description}</p>
          <dl className="mt-2 grid grid-cols-[160px_1fr] gap-x-4 gap-y-1.5">
            <Row k={t('turnover')} v={b.turnover ? t(`turnoverValue.${b.turnover}`) : null} />
            <Row k={t('funds')} v={b.sourceOfFunds ? t(`fundsValue.${b.sourceOfFunds}`) : null} />
            <Row k={t('countries')} v={c.operatingCountries.join(', ')} />
            {b.website ? <Row k={t('website')} v={b.website} /> : null}
            {c.addonNames?.length ? <Row k={t('addons')} v={c.addonNames.join(', ')} /> : null}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
