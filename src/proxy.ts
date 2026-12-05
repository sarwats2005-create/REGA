import createIntlMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { refreshSession } from './lib/supabase/session';

const handleLocale = createIntlMiddleware(routing);

export async function proxy(request: NextRequest) {
  const response = handleLocale(request);
  return refreshSession(request, response);
}

export const config = {
  // Pages only: skip API routes, Next.js files and anything with a dot (sw.js, icons, manifest…).
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
