// Pure module (no Vendure, no environment). Every piece of member-written text passes through `cleanText`:
// plain text only, normalised, bounded, and free of anything that contacts or identifies a person off-platform.

export type TextRejection = 'EMPTY' | 'TOO_SHORT' | 'TOO_LONG' | 'URL' | 'EMAIL' | 'PHONE' | 'NOT_TEXT';
export type CleanTextResult = { ok: true; value: string } | { ok: false; reason: TextRejection; message: string };

export interface CleanTextOptions {
  /** Shown in messages: "Your comment ...". */
  label?: string;
  /** Minimum length in code points (default 1). */
  min?: number;
  /** Maximum length in code points. */
  max: number;
  /** Keep line breaks (collapsed to at most one blank line). Single-line fields lose them. */
  multiline?: boolean;
  /** An empty result is accepted and returned as '' (optional fields). */
  allowEmpty?: boolean;
}

// Invisible and formatting characters that must never be stored: bidirectional overrides and isolates, zero-width space,
// joiners and word joiner, the soft hyphen, BOM, interlinear marks, private use, lone surrogates, non-characters, variation
// selectors 1-15 (U+FE0F, the emoji presentation selector, is kept) and the Hangul/Braille "blank" fillers.
const INVISIBLE_CORE = '\\p{Cf}\\p{Co}\\p{Cs}\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u3164\\uffa0\\ufe00-\\ufe0e\\ufffe\\uffff\\u2800';
const STRIP_SINGLE_LINE = new RegExp(`[\\p{Cc}${INVISIBLE_CORE}]`, 'gu');
// Multi-line text keeps U+000A (line feed): every other C0/C1 control character goes.
const STRIP_MULTI_LINE = new RegExp(`[\\u0000-\\u0009\\u000b-\\u001f\\u007f-\\u009f${INVISIBLE_CORE}]`, 'gu');

const URL_LIKE = /(?:\bwww\.|\b(?:h(?:tt|xx)ps?|ftps?):|\/\/[a-z0-9]|\\\\[a-z0-9])/i;
// A bare domain such as "shop.example.com" or "instagram.com/name". TLD letters must be lower case: that keeps a missing
// space after a full stop ("I love it.So good") from reading as a web address.
const TLDS = 'com|net|org|edu|gov|info|biz|io|co|in|me|app|dev|xyz|shop|store|link|ly|gl|gg|tv|ai|site|online|club|live|page|ru|cn|uk|vip|cloud|tech|click|icu|lol|ws|cc|tk|ml|ga|cf|gq|pw|zip|mov|top|fun|space|website|bio|pro';
const DOMAIN = new RegExp(`(?:^|[^A-Za-z0-9@._-])(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\\.)+(?:${TLDS})(?![A-Za-z0-9])`);
const SOCIAL_SHORTLINK = /\b(?:t\.me|wa\.me|bit\.ly|tinyurl|discord\.gg|linktr\.ee)\b/i;
const OPAQUE_SCHEME = /\b(?:mailto|tel|javascript|data|file|sms|whatsapp|blob):/i;
const EMAIL = /[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@.]{2,}/;

/** "name [at] mail [dot] com" and "name (at) mail (dot) com" read as an address to a person, so they count as one. */
export function deobfuscate(text: string): string {
  return text
    .replace(/\s*[[({<]\s*(?:at|@)\s*[\])}>]\s*/gi, '@')
    .replace(/\s*[[({<]\s*(?:dot|\.)\s*[\])}>]\s*/gi, '.')
    .replace(/\s+at\s+(?=[a-z0-9-]+\s+dot\s+[a-z]{2,})/gi, '@')
    .replace(/\s+dot\s+(?=[a-z]{2,}\b)/gi, '.');
}

/** Nine or more digits with at most two separator characters between them. Dates and clock times are exempted first. */
export function containsPhone(text: string): boolean {
  const withoutDates = text
    .replace(/\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ');
  const candidate = /\+?\d(?:[\s().-]{0,2}\d){8,}/g;
  let match: RegExpExecArray | null;
  while ((match = candidate.exec(withoutDates))) {
    const digits = match[0].replace(/\D/g, '').length;
    if (digits >= 10 || match[0].startsWith('+') || !/\s/.test(match[0])) return true;
  }
  return false;
}

export function containsUrl(text: string): boolean {
  const probe = deobfuscate(text);
  return URL_LIKE.test(probe) || DOMAIN.test(probe) || SOCIAL_SHORTLINK.test(probe) || OPAQUE_SCHEME.test(probe);
}
export function containsEmail(text: string): boolean { return EMAIL.test(deobfuscate(text)); }

/** Strips what must never be stored, then normalises. Pure and idempotent. */
export function normalizeText(input: string, multiline: boolean): string {
  // Every kind of line break becomes "\n" first, so stripping controls below cannot glue two lines together.
  let value = input.normalize('NFC').replace(/\r\n?|\u2028|\u2029|\u0085/g, '\n').replace(/[\t\f\v]/g, ' ');
  // A single-line field turns line breaks into spaces first, because stripping control characters would otherwise delete them and glue two words together.
  if (!multiline) value = value.replace(/\n/g, ' ');
  value = value.replace(multiline ? STRIP_MULTI_LINE : STRIP_SINGLE_LINE, '');
  if (multiline) {
    value = value.replace(/[^\S\n]+/g, ' ').split('\n').map(line => line.trim()).join('\n').replace(/\n{3,}/g, '\n\n');
  } else {
    value = value.replace(/\s+/g, ' ');
  }
  return value.trim();
}

export const codePointLength = (value: string) => Array.from(value).length;

export function cleanText(input: unknown, options: CleanTextOptions): CleanTextResult {
  const label = options.label ?? 'This text';
  if (typeof input !== 'string') return { ok: false, reason: 'NOT_TEXT', message: `${label} must be plain text.` };
  // An absurd input is refused before any regex runs on it: bounded work per request.
  if (input.length > options.max * 8 + 64) return { ok: false, reason: 'TOO_LONG', message: `${label} must be at most ${options.max} characters.` };
  const value = normalizeText(input, options.multiline === true);
  const length = codePointLength(value);
  if (length === 0) {
    return options.allowEmpty ? { ok: true, value: '' } : { ok: false, reason: 'EMPTY', message: `${label} cannot be empty.` };
  }
  const min = options.min ?? 1;
  if (length < min) return { ok: false, reason: 'TOO_SHORT', message: `${label} must be at least ${min} character${min === 1 ? '' : 's'}.` };
  if (length > options.max) return { ok: false, reason: 'TOO_LONG', message: `${label} must be at most ${options.max} characters.` };
  if (containsEmail(value)) return { ok: false, reason: 'EMAIL', message: `${label}: email addresses are not allowed here.` };
  if (containsUrl(value)) return { ok: false, reason: 'URL', message: `${label}: links and web addresses are not allowed here.` };
  if (containsPhone(value)) return { ok: false, reason: 'PHONE', message: `${label}: phone numbers and long digit sequences are not allowed here.` };
  return { ok: true, value };
}

/** The API code for a rejection: content rules are TEXT_REJECTED, size and shape are INVALID_INPUT. */
export function rejectionCode(reason: TextRejection): 'TEXT_REJECTED' | 'INVALID_INPUT' {
  return reason === 'URL' || reason === 'EMAIL' || reason === 'PHONE' ? 'TEXT_REJECTED' : 'INVALID_INPUT';
}

/**
 * Comparison key for a display name: NFKC, lowercased, letters and digits only. "Maya L.", "maya  l" and "MAYA L" in full-width letters
 * are one name. A name whose key is shorter than two characters has no usable key.
 */
export function displayKey(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Words nobody but staff may use as (or next to) a display name. Compared against the display key. */
const RESERVED_EXACT_OR_NEAR = ['admin', 'staff', 'support', 'founder', 'security', 'help', 'team', 'system', 'null', 'undefined', 'deleted', 'anonymous', 'owner'];
const RESERVED_ANYWHERE = ['moderator', 'administrator', 'official', 'angelsdemons', 'angelsanddemons', 'adteam', 'adofficial'];
export function isReservedName(name: string): boolean {
  const key = displayKey(name);
  if (RESERVED_ANYWHERE.some(part => key.includes(part))) return true;
  // "admin", "admin2", "theadmin", "the admin 7": the word alone, with an optional "the" and trailing digits.
  const core = key.replace(/^the/, '').replace(/\d+$/, '');
  return RESERVED_EXACT_OR_NEAR.includes(core);
}

const MEMBER_FIRST_NAME = /[^\p{L}\p{N} '-]+/gu;
/** Candidate display names for a new member, most natural first: "Maya L.", "Maya L. 2", ... then an anonymous fallback. */
export function displayNameCandidates(firstName: string, lastName: string, random: () => number = Math.random): string[] {
  const first = (firstName ?? '').normalize('NFKC').replace(MEMBER_FIRST_NAME, '').replace(/\s+/g, ' ').trim().slice(0, 18);
  const initial = Array.from((lastName ?? '').normalize('NFKC').replace(MEMBER_FIRST_NAME, '').trim())[0];
  const stem = [first, initial ? `${initial.toUpperCase()}.` : ''].filter(Boolean).join(' ').trim();
  const usable = (name: string) => displayKey(name).length >= 2 && !isReservedName(name);
  const base = stem && usable(stem) ? stem : 'Member';
  const candidates = [base, ...Array.from({ length: 59 }, (_, index) => `${base} ${index + 2}`)];
  candidates.push(`Member ${1000 + Math.floor(random() * 9000)}`, `Member ${100000 + Math.floor(random() * 900000)}`);
  return candidates.map(name => name.slice(0, 30)).filter(usable);
}
