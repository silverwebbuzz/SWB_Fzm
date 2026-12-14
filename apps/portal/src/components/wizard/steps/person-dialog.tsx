'use client';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Country, FormationRules, Person } from '@/lib/types';
import { missingFields, PersonFields } from './person-fields';

/** Adds or edits a manager, director or beneficial owner who is not a shareholder. Mount it fresh for each person. */
export function PersonDialog({ person, countries, rules, serverErrors, onClose, onSave }: {
  person: Person; countries: Country[]; rules: FormationRules; serverErrors: Record<string, string>; onClose: () => void; onSave: (p: Person) => void;
}) {
  const t = useTranslations('wizard.person');
  const [p, setP] = useState(person);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = () => {
    const clean: Person = { ...p, passportNumber: p.passportNumber?.replace(/\s+/g, '').toUpperCase() || undefined };
    const e = missingFields(clean, t, rules.passportSpecialPageRequired, rules.immigrationQuestions);
    setErrors(e);
    if (Object.keys(e).length) return;
    onSave(clean);
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('individualTitle')}</DialogTitle>
          <DialogDescription>{t('individualBody')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <PersonFields
            person={p} onChange={setP} prefix="dlg" countries={countries} errors={{ ...serverErrors, ...errors }}
            specialPageRequired={rules.passportSpecialPageRequired} immigrationQuestions={rules.immigrationQuestions}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t('cancel')}</Button>
            <Button type="submit">{t('save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
