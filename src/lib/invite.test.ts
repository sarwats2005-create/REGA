import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loginUrl, looksLikePin, viberLink, whatsappLink } from './invite';

test('WhatsApp link: digits only, text encoded', () => {
  assert.equal(whatsappLink('+9647500000001', 'سڵاو Ahmed'), 'https://wa.me/9647500000001?text=%D8%B3%DA%B5%D8%A7%D9%88%20Ahmed');
});

test('Kurdish, Arabic, Turkish and English texts come back letter for letter', () => {
  for (const text of ['بەخێربێیت بۆ ڕێگا', 'مرحبًا بك في ريگا', "Rêga Bus'a hoş geldiniz: ğüşıöç", 'Hello & welcome #1?']) {
    const url = new URL(whatsappLink('+9647500000001', text));
    assert.equal(url.searchParams.get('text'), text);
  }
});

test('Viber link keeps the + encoded', () => {
  assert.equal(viberLink('+9647500000001'), 'viber://chat?number=%2B9647500000001');
});

test('login link opens the right tab', () => {
  assert.equal(loginUrl('https://rega-bus.vercel.app/', 'ckb', 'driver'), 'https://rega-bus.vercel.app/ckb/login?as=driver');
});

test('no invite text in any language has a PIN', () => {
  for (const lang of ['en', 'ckb', 'ar', 'tr']) {
    const messages = JSON.parse(readFileSync(`src/messages/${lang}.json`, 'utf8')) as { invite: Record<string, string> };
    for (const key of ['driverMessage', 'parentLinkMessage']) {
      const text = messages.invite[key] ?? '';
      assert.ok(text.length > 0, `${lang} invite.${key} missing`);
      assert.ok(!text.includes('{pin}'), `${lang} invite.${key} has {pin}`);
    }
  }
});

test('the PIN guard', () => {
  assert.ok(looksLikePin('PIN: 1234'));
  assert.ok(!looksLikePin('Mobile: +964 750 000 0001'));
});
