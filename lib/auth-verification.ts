/**
 * Feature flag controlling whether email verification is required for new
 * clinic signups and staff logins.
 *
 * Temporarily disabled by default (`EMAIL_VERIFICATION_REQUIRED !== 'true'`).
 * Set `EMAIL_VERIFICATION_REQUIRED="true"` to re-enable verification emails and
 * the mandatory `/verify-email` onboarding step without modifying the database
 * schema or authentication architecture.
 */
export function isEmailVerificationRequired(): boolean {
  return process.env.EMAIL_VERIFICATION_REQUIRED === 'true'
}
