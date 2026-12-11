import { NextResponse, type NextRequest } from 'next/server';

/** Public pages: sign-in, document verification (QR codes) and the return from the payment page. */
const PUBLIC = ['/login', '/verify', '/pay'];

/** Sends visitors without a portal session cookie to the sign-in page. The API still checks every request. */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  if (!req.cookies.get('swb_csid')) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = pathname === '/' ? '' : `?returnTo=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|icon.svg|brand/).*)'],
};
