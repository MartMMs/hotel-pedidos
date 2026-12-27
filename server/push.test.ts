import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { assinar, cifrar, inscricaoValida, novasChaves } from './push.ts';

// RFC 8291, seção 5 e apêndice A.
const DELA = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };

test('cifra igual ao exemplo da RFC 8291', () => {
  const r = cifrar('When I grow up, I want to be a watermelon', DELA, Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'), 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
  assert.equal(r.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('assinatura VAPID confere com a chave pública', () => {
  const v = novasChaves(), [, jwt] = assinar('https://fcm.googleapis.com/fcm/send/x', v, 0).match(/t=(.+), k=/)!;
  const [c, d, s] = jwt.split('.'), pub = Buffer.from(v.publica, 'base64url');
  const chave = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(`${c}.${d}`), { key: chave, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
  assert.deepEqual(JSON.parse(Buffer.from(d, 'base64url').toString()), { aud: 'https://fcm.googleapis.com', exp: 43200, sub: 'mailto:contato@example.com' });
});

test('só aceita os serviços de aviso dos navegadores', () => {
  const ok = (endpoint: unknown, x = {}) => inscricaoValida({ ...DELA, endpoint, ...x });
  for (const e of ['https://fcm.googleapis.com/fcm/send/a', 'https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-by3p.notify.windows.com/w/?token=a']) assert.ok(ok(e), e);
  for (const e of ['http://fcm.googleapis.com/a', 'https://localhost/a', 'https://192.168.0.1/a', 'https://fcm.googleapis.com.mau.com/a', 'https://fcm.googleapis.com:8080/a', 'https://x@mau.com/fcm.googleapis.com', '', null, 5]) assert.ok(!ok(e), String(e));
  assert.ok(!ok('https://web.push.apple.com/a', { auth: 'curto' }));
  assert.ok(!ok('https://web.push.apple.com/a', { p256dh: 'BAAA' }));
  assert.ok(!inscricaoValida(undefined));
});
