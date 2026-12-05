import type { AuthError } from '@supabase/supabase-js';

export type LoginErrorKey =
  | 'phoneNotRegistered'
  | 'codeWrong'
  | 'staffWrong'
  | 'tooManyRequests'
  | 'network'
  | 'generic';

/** Turns a Supabase login error into one plain message key (see messages → login.errors). */
export function loginErrorKey(error: AuthError, step: 'otp-send' | 'otp-verify' | 'password'): LoginErrorKey {
  // Helps during setup (e.g. phone provider not turned on). Contains no personal data.
  console.warn('Login error', { step, code: error.code, status: error.status, message: error.message });

  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'network';
  if (error.status === 429 || error.code === 'over_sms_send_rate_limit' || error.code === 'over_request_rate_limit') {
    return 'tooManyRequests';
  }
  if (step === 'otp-send') {
    if (error.code === 'otp_disabled' || error.code === 'signup_disabled' || error.code === 'user_not_found') {
      return 'phoneNotRegistered';
    }
    if (error.status === 400 || error.status === 422) return 'phoneNotRegistered';
    return 'generic';
  }
  if (step === 'otp-verify') return 'codeWrong';
  if (error.code === 'invalid_credentials' || error.status === 400) return 'staffWrong';
  return 'generic';
}
