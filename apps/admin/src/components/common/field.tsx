import { Label } from '@/components/ui/label';

/** Label + control + hint/error, used by every form. */
export function Field({ label, htmlFor, error, hint, children, className }: { label: string; htmlFor?: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor} className="mb-1.5">{label}</Label>
      {children}
      {error ? <p className="mt-1.5 text-xs font-semibold text-destructive">{error}</p> : hint ? <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
