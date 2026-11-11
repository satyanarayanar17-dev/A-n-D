/**
 * Copy guardrails from the website specification: Angels are not religion, heaven or
 * holiness; Demons are not Satan, hell, evil or horror; never "good people versus bad
 * people"; no discount-led language. The brand name and the side names are fine.
 * These run in a unit test over every string the storefront renders.
 */
export interface CopyRule {
  id: string;
  pattern: RegExp;
  reason: string;
}

export interface CopyViolation {
  rule: string;
  match: string;
  reason: string;
}

export const COPY_RULES: readonly CopyRule[] = [
  { id: 'religion', pattern: /\b(heaven|heavens|heavenly|holy|holiness|divine|divinely|halo|halos|sacred|saint|saints|angelic|prayer|blessed)\b/i, reason: 'frames the brand as religion' },
  { id: 'devil', pattern: /\b(devil|devils|satan|satanic|hell|hellish|damned|damnation|evil|wicked|sin|sins|sinful|rapture|demonic|infernal)\b/i, reason: 'frames Demons as evil' },
  { id: 'horror', pattern: /\b(horror|monster|monsters|gore|creepy|scary|spooky)\b/i, reason: 'horror styling' },
  { id: 'good-vs-bad', pattern: /\b(good people|bad people|good versus bad|good vs\.? bad|good and evil|us versus them)\b/i, reason: 'good-versus-bad framing' },
  { id: 'discount', pattern: /\b(sale|discount|discounts|clearance|coupon|flash deal)\b|%\s*off\b/i, reason: 'discount-led presentation' },
];

/** Returns every violation in `text`, ignoring any phrase listed in `allowed` (case-insensitive). */
export function findViolations(text: string, allowed: readonly string[] = []): CopyViolation[] {
  let scrubbed = text;
  for (const phrase of allowed) {
    if (!phrase) continue;
    scrubbed = scrubbed.split(new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')).join(' ');
  }
  const found: CopyViolation[] = [];
  for (const rule of COPY_RULES) {
    const match = scrubbed.match(rule.pattern);
    if (match) found.push({ rule: rule.id, match: match[0], reason: rule.reason });
  }
  return found;
}

/**
 * Slugs, ids, URLs and class names are identifiers, not copy: a single token holding a
 * separator or a digit ("angels-heaven", "/products/x", "ad-feather"). A plain word is copy.
 */
export function isIdentifierLike(text: string): boolean {
  return /^[A-Za-z0-9_.:/#?=&%@~+-]+$/.test(text) && /[-_./:#?=&%@~+0-9]/.test(text);
}
