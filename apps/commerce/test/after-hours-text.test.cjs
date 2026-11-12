const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node/register/transpile-only');
const text = require('../src/plugins/after-hours/text');

const chr = (...codes) => String.fromCodePoint(...codes);
const single = { label: 'The text', max: 100 };

test('cleanText normalises to NFC, collapses whitespace and trims', () => {
  assert.deepEqual(text.cleanText('  hello   world  ', single), { ok: true, value: 'hello world' });
  assert.deepEqual(text.cleanText('line one\nline two\t\tend', single), { ok: true, value: 'line one line two end' }, 'single-line fields lose line breaks');
  const decomposed = 'cafe' + chr(0x301);
  assert.equal(text.cleanText(decomposed, single).value, 'caf' + chr(0xe9), 'NFC composes the accent');
  assert.equal(text.cleanText(text.cleanText('  a   b ', single).value, single).value, 'a b', 'idempotent');
});

test('cleanText keeps paragraphs in multi-line fields but never more than one blank line', () => {
  const result = text.cleanText('first\r\nsecond\n\n\n\nthird   \n   fourth', { ...single, multiline: true });
  assert.deepEqual(result, { ok: true, value: 'first\nsecond\n\nthird\nfourth' });
  assert.equal(text.cleanText('a' + chr(0x2028) + 'b' + chr(0x2029) + 'c', { ...single, multiline: true }).value, 'a\nb\nc');
});

test('cleanText strips control, bidirectional, zero-width and other invisible characters', () => {
  const hostile = [
    'ab' + chr(0x200b) + 'cd', 'ab' + chr(0x200c) + 'cd', 'ab' + chr(0x200d) + 'cd', 'ab' + chr(0x2060) + 'cd', 'ab' + chr(0xfeff) + 'cd',
    'ab' + chr(0x00ad) + 'cd', 'ab' + chr(0x202e) + 'cd', 'ab' + chr(0x202a) + 'cd', 'ab' + chr(0x2066) + 'cd', 'ab' + chr(0x2069) + 'cd',
    'ab' + chr(0x200e) + 'cd', 'ab' + chr(0x200f) + 'cd', 'ab' + chr(0x061c) + 'cd', 'ab' + chr(0x0000) + 'cd', 'ab' + chr(0x0007) + 'cd',
    'ab' + chr(0x007f) + 'cd', 'ab' + chr(0x0080) + 'cd', 'ab' + chr(0xe000) + 'cd', 'ab' + chr(0x180e) + 'cd', 'ab' + chr(0xfe0e) + 'cd', 'ab' + chr(0x3164) + 'cd',
  ];
  for (const value of hostile) {
    for (const multiline of [false, true]) {
      const result = text.cleanText(value, { ...single, multiline });
      assert.equal(result.ok, true, JSON.stringify(value));
      assert.equal(result.value.replace(/\n/g, ''), 'abcd', JSON.stringify(value));
    }
  }
  assert.equal(text.cleanText('a' + chr(0x0085) + 'b', single).value, 'a b', 'a next-line character is a line break, so it becomes a space');
  assert.equal(text.cleanText('x' + chr(0x202e) + '.gpj', single).ok, true, 'a right-to-left override cannot disguise a file name: it is removed');
  // Real text survives: accents, scripts and emoji.
  assert.equal(text.cleanText('Caf' + chr(0xe9) + ' ' + chr(0x65e5, 0x672c, 0x8a9e) + ' ' + chr(0x1f60a), single).value, 'Caf' + chr(0xe9) + ' ' + chr(0x65e5, 0x672c, 0x8a9e) + ' ' + chr(0x1f60a));
});

test('cleanText bounds length in code points and rejects empty and non-text input', () => {
  assert.equal(text.cleanText('', single).reason, 'EMPTY');
  assert.equal(text.cleanText('   \n  ', single).reason, 'EMPTY');
  assert.equal(text.cleanText(chr(0x200b, 0x200b), single).reason, 'EMPTY', 'only invisible characters is empty');
  assert.deepEqual(text.cleanText('', { ...single, allowEmpty: true }), { ok: true, value: '' });
  assert.equal(text.cleanText('ab', { ...single, min: 3 }).reason, 'TOO_SHORT');
  assert.equal(text.cleanText('x'.repeat(101), single).reason, 'TOO_LONG');
  assert.equal(text.cleanText('x'.repeat(100), single).ok, true);
  assert.equal(text.cleanText(chr(0x1f600).repeat(100), single).ok, true, 'length counts code points, not UTF-16 units');
  assert.equal(text.cleanText(chr(0x1f600).repeat(101), single).reason, 'TOO_LONG');
  assert.equal(text.cleanText('x'.repeat(100_000), single).reason, 'TOO_LONG', 'absurd input is refused before any pattern runs');
  for (const value of [undefined, null, 42, {}, ['a'], true]) assert.equal(text.cleanText(value, single).reason, 'NOT_TEXT');
  assert.equal(text.rejectionCode('URL'), 'TEXT_REJECTED');
  assert.equal(text.rejectionCode('EMAIL'), 'TEXT_REJECTED');
  assert.equal(text.rejectionCode('PHONE'), 'TEXT_REJECTED');
  assert.equal(text.rejectionCode('TOO_LONG'), 'INVALID_INPUT');
  assert.equal(text.rejectionCode('EMPTY'), 'INVALID_INPUT');
});

test('cleanText rejects URLs, web addresses and link-like schemes', () => {
  for (const value of [
    'see https://example.com/page', 'http://example.com', 'HTTPS://EXAMPLE.COM', 'hxxp://example.com', 'ftp://files.example.org', 'visit www.example.org', 'WWW.Example.Org',
    'shop.example.com', 'example.com/shop', 'instagram.com/someone', 'go to bit.ly/abc', 'join t.me/group', 'wa.me/919999999999', 'mailto:someone', 'javascript:alert(1)',
    'data:text/html;base64,AAAA', 'file:///etc/passwd', 'tel:+911234567', '//cdn.example.net/x.js', 'my site is example [dot] com', 'try shop(dot)io', 'name.co.in is mine',
    'check my.page.link now', 'download from example.zip', 'discord.gg/invite',
  ]) {
    const result = text.cleanText(value, single);
    assert.equal(result.reason, 'URL', value);
  }
});

test('cleanText rejects email addresses, including simple obfuscations', () => {
  for (const value of ['mail me at someone@example.com', 'a@b.co', 'first.last+tag@sub.example.co.in', 'write someone [at] example [dot] com', 'someone (at) example (dot) org', 'someone at example dot com']) {
    assert.ok(['EMAIL', 'URL'].includes(text.cleanText(value, single).reason), value);
  }
  assert.equal(text.cleanText('someone@example.com', single).reason, 'EMAIL');
  assert.equal(text.cleanText('meet @ 5 pm at the cafe', single).ok, true, 'a lone @ is not an address');
  assert.equal(text.cleanText('follow @sky_walker for more', single).ok, true, 'a handle is not an address');
});

test('cleanText rejects phone numbers and long digit runs but not dates, times, prices or short numbers', () => {
  for (const value of ['call 9876543210', 'call 98765 43210', 'call +91 98765 43210', 'call +91-98765-43210', 'call (022) 2345 6789', 'whatsapp 98765.43210', 'my number is 987654321', 'order id 1234567890123']) {
    assert.equal(text.cleanText(value, single).reason, 'PHONE', value);
  }
  for (const value of [
    'meet on 12-11-2026 at 18:30', 'we start at 6:30 pm', 'it was 1999 rupees', 'sizes 38 40 42 are gone', 'ISO 2026-11-12 18:00 works', 'only 5 left', 'room 204, floor 3',
    'price 1,999 or 2,499', 'draw the number 12345678 on a card',
  ]) {
    assert.equal(text.cleanText(value, single).ok, true, value);
  }
});

test('cleanText messages name the field, and an allowed text passes through untouched', () => {
  assert.match(text.cleanText('see https://example.com', { ...single, label: 'Your comment' }).message, /^Your comment: links and web addresses are not allowed here\.$/);
  assert.match(text.cleanText('', { ...single, label: 'The title' }).message, /^The title cannot be empty\.$/);
  assert.match(text.cleanText('ab', { ...single, label: 'The title', min: 3 }).message, /at least 3 characters/);
  assert.equal(text.cleanText('Styling Cloud Nine: how do you layer it for a cool evening?', single).ok, true);
});

test('display keys fold case, width, accents of compatibility forms and punctuation', () => {
  assert.equal(text.displayKey('Maya L.'), 'mayal');
  assert.equal(text.displayKey('maya  l'), 'mayal');
  assert.equal(text.displayKey('  MAYA-L!! '), 'mayal');
  assert.equal(text.displayKey(chr(0xff2d, 0xff21, 0xff39, 0xff21) + ' L'), 'mayal', 'full-width letters fold to ASCII');
  assert.equal(text.displayKey('Skye 7'), 'skye7');
  assert.equal(text.displayKey('!!'), '');
  assert.notEqual(text.displayKey('Maya L. 2'), text.displayKey('Maya L.'));
});

test('reserved display names block staff words and look-alikes, not ordinary names', () => {
  for (const name of ['admin', 'Admin', 'ADMIN 7', 'the admin', 'Moderator', 'moderator_bot', 'Official', 'A&D Official', 'Angels & Demons Official', 'Staff', 'support', 'Founder', 'Security', 'System', 'null', 'Mod-erator']) {
    assert.equal(text.isReservedName(name), true, name);
  }
  for (const name of ['Maya L.', 'Skye', 'Adrian', 'Helen', 'Teamo', 'Sysadmin Sam', 'Officer Kay']) assert.equal(text.isReservedName(name), false, name);
});

test('generated display names are natural, unique-able, and never reserved', () => {
  const candidates = text.displayNameCandidates('Maya', 'Local');
  assert.equal(candidates[0], 'Maya L.');
  assert.equal(candidates[1], 'Maya L. 2');
  assert.ok(candidates.length > 20);
  assert.ok(candidates.every(name => Array.from(name).length <= 30 && text.displayKey(name).length >= 2));
  assert.equal(new Set(candidates.map(text.displayKey)).size, candidates.length, 'every candidate has a distinct key');
  assert.equal(text.displayNameCandidates('', '')[0], 'Member');
  assert.equal(text.displayNameCandidates('evil.com/x', 'y')[0], 'evilcomx Y.', 'dots and slashes are dropped from the account names');
  assert.equal(text.displayNameCandidates('Admin', '')[0], 'Member', 'a reserved first name falls back');
  assert.ok(text.displayNameCandidates('A', '', () => 0.5).some(name => /^Member \d+$/.test(name)), 'an anonymous fallback exists at the end');
  assert.ok(text.displayNameCandidates('Xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'Zed').every(name => Array.from(name).length <= 30));
});
