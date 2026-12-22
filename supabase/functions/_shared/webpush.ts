// Web Push sem serviço pago: assinatura VAPID (RFC 8292) e criptografia da mensagem
// (RFC 8291, "aes128gcm"), tudo com Web Crypto. Sem APIs do Deno: roda também no Node
// (testado em webpush.test.ts com vitest).
//
// Chaves VAPID no formato usado pela biblioteca web-push:
//   pública = 65 bytes (0x04 || x || y) em base64url; privada = 32 bytes (d) em base64url.

const enc = new TextEncoder();

// ───────────── base64url ─────────────

export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(texto: string): Uint8Array {
  const t = texto.trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(t)) throw new Error("base64url inválido");
  const bin = atob(t.padEnd(t.length + ((4 - (t.length % 4)) % 4), "="));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function juntar(...partes: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

/** Cópia com ArrayBuffer próprio (BufferSource aceito por qualquer versão dos tipos). */
const buf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

// ───────────── Chaves ─────────────

export type ChavesVapid = { publica: string; privada: string; assunto: string };

/** Contato do VAPID: mailto:email ou https://site. */
export const assuntoValido = (s: string | undefined | null): boolean => !!s && /^(mailto:[^@\s]+@[^@\s]+|https:\/\/\S+)$/.test(s);

/** Confere o formato das chaves (sem ir à rede). Devolve a mensagem do problema ou null. */
export function validarChaves(c: Partial<ChavesVapid>): string | null {
  try {
    if (!c.publica || b64urlDecode(c.publica).length !== 65 || b64urlDecode(c.publica)[0] !== 4) return "Chave pública VAPID inválida (esperado 65 bytes em base64url).";
    if (!c.privada || b64urlDecode(c.privada).length !== 32) return "Chave privada VAPID inválida (esperado 32 bytes em base64url).";
  } catch {
    return "Chave VAPID com caracteres inválidos.";
  }
  if (!assuntoValido(c.assunto)) return "VAPID_SUBJECT precisa ser mailto:email ou https://site.";
  return null;
}

async function chavePrivadaAssinatura(c: ChavesVapid): Promise<CryptoKey> {
  const pub = b64urlDecode(c.publica);
  const jwk: JsonWebKey = {
    kty: "EC", crv: "P-256", ext: false,
    x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33, 65)), d: c.privada.trim(),
  };
  return await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

/** Gera um par de chaves VAPID novo (usado pelo script do diretor e nos testes). */
export async function gerarChavesVapid(): Promise<{ publica: string; privada: string }> {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", par.privateKey);
  return { publica: b64urlEncode(pub), privada: jwk.d! };
}

// ───────────── VAPID (JWT ES256) ─────────────

/** Origem (scheme://host) do endpoint: é o "aud" do token. */
export function audiencia(endpoint: string): string {
  const u = new URL(endpoint);
  if (u.protocol !== "https:") throw new Error("Endpoint de push precisa ser https.");
  return u.origin;
}

/** Token VAPID assinado (válido por até 12 h, limite do protocolo é 24 h). */
export async function jwtVapid(c: ChavesVapid, aud: string, agoraSeg = Math.floor(Date.now() / 1000), validadeSeg = 12 * 3600): Promise<string> {
  const cab = b64urlEncode(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const corpo = b64urlEncode(enc.encode(JSON.stringify({ aud, exp: agoraSeg + validadeSeg, sub: c.assunto })));
  const dados = `${cab}.${corpo}`;
  const k = await chavePrivadaAssinatura(c);
  // Web Crypto devolve a assinatura já no formato JWS (r || s, 64 bytes).
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, buf(enc.encode(dados))));
  return `${dados}.${b64urlEncode(sig)}`;
}

/** Cabeçalho Authorization do envio. */
export async function cabecalhoVapid(c: ChavesVapid, endpoint: string, agoraSeg?: number): Promise<string> {
  return `vapid t=${await jwtVapid(c, audiencia(endpoint), agoraSeg)}, k=${c.publica.trim()}`;
}

// ───────────── Criptografia da mensagem (RFC 8291 / 8188) ─────────────

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", buf(ikm), "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: buf(salt), info: buf(info) }, k, bytes * 8));
}

export type InscricaoPush = { endpoint: string; p256dh: string; auth: string };

/** Deriva chave de conteúdo e nonce (usado para cifrar e, nos testes, para decifrar). */
export async function derivarChaves(ecdhSecreto: Uint8Array, authSecreto: Uint8Array, uaPublica: Uint8Array, asPublica: Uint8Array, salt: Uint8Array) {
  const keyInfo = juntar(enc.encode("WebPush: info\0"), uaPublica, asPublica);
  const ikm = await hkdf(ecdhSecreto, authSecreto, keyInfo, 32);
  const cek = await hkdf(ikm, salt, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt, enc.encode("Content-Encoding: nonce\0"), 12);
  return { cek, nonce };
}

/**
 * Cifra a mensagem para a inscrição (um único registro aes128gcm).
 * Opções de teste: chave efêmera e salt fixos.
 */
export async function cifrar(
  texto: string,
  insc: Pick<InscricaoPush, "p256dh" | "auth">,
  teste: { efemera?: CryptoKeyPair; salt?: Uint8Array } = {},
): Promise<Uint8Array> {
  const uaPublica = b64urlDecode(insc.p256dh);
  const authSecreto = b64urlDecode(insc.auth);
  if (uaPublica.length !== 65 || uaPublica[0] !== 4) throw new Error("Chave do aparelho inválida.");
  if (authSecreto.length < 16) throw new Error("Segredo do aparelho inválido.");
  const dados = enc.encode(texto);
  if (dados.length > 3800) throw new Error("Mensagem grande demais para push.");

  const efemera = teste.efemera ?? await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPublica = new Uint8Array(await crypto.subtle.exportKey("raw", efemera.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", buf(uaPublica), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, efemera.privateKey, 256));
  const salt = teste.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const { cek, nonce } = await derivarChaves(ecdh, authSecreto, uaPublica, asPublica, salt);

  const chave = await crypto.subtle.importKey("raw", buf(cek), "AES-GCM", false, ["encrypt"]);
  const claro = juntar(dados, new Uint8Array([2])); // 0x02 = último registro, sem preenchimento
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(nonce) }, chave, buf(claro)));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return juntar(salt, rs, new Uint8Array([asPublica.length]), asPublica, cifrado);
}

// ───────────── Envio ─────────────

export type ResultadoEnvio = { ok: boolean; status: number; expirada: boolean; erro?: string };

/** O que fazer com a resposta do serviço de push do aparelho (função pura). */
export function interpretarStatus(status: number): ResultadoEnvio {
  if (status >= 200 && status < 300) return { ok: true, status, expirada: false };
  // 404/410: o aparelho cancelou a inscrição (app removido, permissão retirada).
  if (status === 404 || status === 410) return { ok: false, status, expirada: true, erro: "Inscrição expirada" };
  if (status === 413) return { ok: false, status, expirada: false, erro: "Mensagem grande demais" };
  if (status === 401 || status === 403) return { ok: false, status, expirada: false, erro: "Chave VAPID recusada" };
  if (status === 429) return { ok: false, status, expirada: false, erro: "Serviço de push pediu para esperar" };
  return { ok: false, status, expirada: false, erro: `Serviço de push respondeu ${status}` };
}

export type Mensagem = { titulo: string; corpo: string; url?: string; tag?: string };

/** Envia uma notificação. `urgente` pede entrega imediata (alertas de temperatura). */
export async function enviarPush(
  c: ChavesVapid,
  insc: InscricaoPush,
  msg: Mensagem,
  opts: { ttlSeg?: number; urgente?: boolean; fetcher?: typeof fetch } = {},
): Promise<ResultadoEnvio> {
  try {
    audiencia(insc.endpoint);
    const corpo = await cifrar(JSON.stringify(msg), insc);
    const r = await (opts.fetcher ?? fetch)(insc.endpoint, {
      method: "POST",
      headers: {
        Authorization: await cabecalhoVapid(c, insc.endpoint),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(opts.ttlSeg ?? 12 * 3600),
        Urgency: opts.urgente ? "high" : "normal",
        // A Apple recusa alguns formatos de Topic; nela o cabeçalho não é enviado.
        ...(msg.tag && !insc.endpoint.includes("push.apple.com") ? { Topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || "gos" } : {}),
      },
      body: buf(corpo),
    });
    const res = interpretarStatus(r.status);
    if (res.ok) { await r.body?.cancel().catch(() => {}); return res; }
    // Motivo devolvido pelo serviço (ex.: Apple {"reason":"BadJwtToken"}), para diagnóstico.
    const motivo = (await r.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 120);
    return motivo ? { ...res, erro: `${res.erro}: ${motivo}` } : res;
  } catch (e) {
    return { ok: false, status: 0, expirada: false, erro: (e as Error).message };
  }
}
