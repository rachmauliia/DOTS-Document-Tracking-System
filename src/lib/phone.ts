/**
 * Phone helpers shared by server code. Supabase Auth stores phones as digits only (E.164 without '+').
 * Indonesian local formats (08xx / 8xx) are normalised to 62xx.
 */
export function normPhone(p: string | null | undefined): string {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8')) d = '62' + d;
  return d;
}

/** A phone usable for Supabase phone OTP: E.164 digits, 10–15 long, not a masked seed value. */
export function usablePhone(raw: string | null | undefined): string | null {
  if (!raw || String(raw).includes('•')) return null;
  const d = normPhone(raw);
  return /^[1-9]\d{9,14}$/.test(d) ? d : null;
}
