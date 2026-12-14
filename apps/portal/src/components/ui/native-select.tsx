import * as React from 'react';
import { cn } from '@/lib/utils';

/** Plain select for long or simple lists (countries, enums): accessible and fast with hundreds of options. */
function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      className={cn('flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50 aria-invalid:border-2 aria-invalid:border-destructive', className)}
      {...props}
    />
  );
}

export { NativeSelect };
