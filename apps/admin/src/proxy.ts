import { NextResponse, type NextRequest } from 'next/server';

/** Sends visitors without a session cookie to the sign-in page. The API still checks every request. */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith('/login')) return NextResponse.next();
  if (!req.cookies.get('swb_sid')) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = pathname === '/' ? '' : `?returnTo=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|brand/).*)'],
};
