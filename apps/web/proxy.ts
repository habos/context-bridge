import { NextResponse, type NextRequest } from 'next/server';

/**
 * Passes the requested path to server components, so a signed-out visitor can be sent to
 * sign-in and brought back to the same page (`/sign-in?callbackURL=<path>`). Only a header is
 * set here; the session itself is checked by the dashboard layout against the database.
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-request-path', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Pages only: API routes, OAuth endpoints, assets and Next internals are left alone.
  matcher: ['/((?!api/|oauth/|\\.well-known/|_next/|icons/|favicon|.*\\.svg$).*)'],
};
