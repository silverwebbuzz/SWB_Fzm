import Link from 'next/link';
import { Logo } from '@/components/common/logo';
import { LanguageSwitch } from './language-switch';

/** Frame for pages anyone can open (document verification, payment return). */
export function PublicFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <Link href="/" aria-label="SWB"><Logo /></Link>
          <LanguageSwitch />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">{children}</main>
    </div>
  );
}
