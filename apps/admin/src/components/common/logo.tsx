import { cn } from '@/lib/utils';

/** SWB logo, rendered in the current text colour so it is black on light and white on dark. */
export function Logo({ compact, className }: { compact?: boolean; className?: string }) {
  const src = compact ? '/brand/mark.svg' : '/brand/logo.svg';
  return (
    <span
      role="img"
      aria-label="SWB"
      className={cn('block bg-current', compact ? 'h-7 w-[21px]' : 'h-7 w-[95px]', className)}
      style={{ maskImage: `url(${src})`, WebkitMaskImage: `url(${src})`, maskRepeat: 'no-repeat', maskSize: 'contain', maskPosition: 'center' }}
    />
  );
}
