import { CONFIG } from '../config';
import type { Dict } from '../i18n';
import type { LockResult } from '../types';

export function noLockText(r: LockResult, t: Dict): string | null {
  switch (r.noLockReason) {
    case 'silent':
      return t.reason.silent;
    case 'unstable': {
      const s = r.minSpreadCents ?? NaN;
      // Preserve fractional cents near the cutoff so an unstable window can be distinguished from the limit.
      const shown = s < CONFIG.lockSpreadCents + 1 ? s.toFixed(1) : String(Math.round(s));
      return t.reason.unstable(shown, CONFIG.lockSpreadCents);
    }
    case 'interrupted':
      return t.reason.interrupted;
    case 'tooShort':
      return t.reason.tooShort(Math.round(r.longestRunMs), CONFIG.lockWindowMs);
    default:
      return null;
  }
}
