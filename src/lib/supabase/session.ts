import { createServerClient } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/types/database';
import { supabaseAnonKey, supabaseUrl } from '@/lib/env';

/** Called by the proxy on every page request: keeps the login session fresh. */
export async function refreshSession(request: NextRequest, response: NextResponse): Promise<NextResponse> {
  const supabase = createServerClient<Database>(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Do not remove: this refreshes an expired session token.
  await supabase.auth.getClaims();
  return response;
}
