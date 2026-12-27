// Web Push sem dependência: mensagem cifrada (RFC 8291) e assinatura VAPID (RFC 8292). push.test.ts confere com o exemplo da RFC.
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';

export type Inscricao = { endpoint: string; p256dh: string; auth: string };
export type Vapid = { publica: string; privada: string };
const b64 = (b: Buffer) => b.toString('base64url');
const de64 = (t: string) => Buffer.from(t, 'base64url');

export function novasChaves(): Vapid {
  const par = createECDH('prime256v1');
  par.generateKeys();
  // A privada pode vir com menos de 32 bytes (zeros à esquerda somem).
  return { publica: b64(par.getPublicKey()), privada: b64(Buffer.concat([Buffer.alloc(32), par.getPrivateKey()]).subarray(-32)) };
}

// salt e privada só são passados pelo teste.
export function cifrar(texto: string, i: Pick<Inscricao, 'p256dh' | 'auth'>, salt = randomBytes(16), privada = novasChaves().privada) {
  const par = createECDH('prime256v1');
  par.setPrivateKey(de64(privada));
  const minha = par.getPublicKey(), dela = de64(i.p256dh);
  const hkdf = (ikm: Buffer, sal: Buffer, info: Buffer | string, n: number) => Buffer.from(hkdfSync('sha256', ikm, sal, info, n));
  const ikm = hkdf(par.computeSecret(dela), de64(i.auth), Buffer.concat([Buffer.from('WebPush: info\0'), dela, minha]), 32);
  const c = createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(4096);
  return Buffer.concat([salt, tamanho, Buffer.from([minha.length]), minha, c.update(texto), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
}

export function assinar(endpoint: string, v: Vapid, agora = Date.now()) {
  const pub = de64(v.publica);
  const chave = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)), d: v.privada } });
  const parte = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const corpo = `${parte({ typ: 'JWT', alg: 'ES256' })}.${parte({ aud: new URL(endpoint).origin, exp: Math.floor(agora / 1000) + 12 * 3600, sub: 'mailto:contato@example.com' })}`;
  return `vapid t=${corpo}.${b64(sign('sha256', Buffer.from(corpo), { key: chave, dsaEncoding: 'ieee-p1363' }))}, k=${v.publica}`;
}

// O endereço vem do celular: só os serviços dos navegadores, senão daria para mandar o servidor acessar qualquer lugar da rede.
const SERVICOS = /^(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export function inscricaoValida(i: any): i is Inscricao {
  try {
    const u = new URL(i.endpoint);
    if (u.protocol !== 'https:' || u.port || !SERVICOS.test(u.hostname) || i.endpoint.length > 1000 || de64(i.auth).length !== 16) return false;
    cifrar('', i);
    return true;
  } catch { return false; }
}

// false = o aparelho desinstalou ou desligou os avisos: apagar o registro.
export async function mandar(i: Inscricao, aviso: object, v: Vapid) {
  const r = await fetch(i.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), body: cifrar(JSON.stringify(aviso), i),
    // Urgência alta em todos: com a normal, o Android segura o aviso até alguém mexer no celular. Depois de 15 min sem sinal, já não serve.
    headers: { Authorization: assinar(i.endpoint, v), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '900', Urgency: 'high' },
  });
  if (r.status === 404 || r.status === 410) return false;
  if (!r.ok) console.error('push:', new URL(i.endpoint).hostname, r.status, (await r.text()).slice(0, 200));
  return true;
}
