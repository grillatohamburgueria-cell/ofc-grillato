import { describe, expect, it } from 'vitest'
import {
  audiencia, b64urlDecode, b64urlEncode, cabecalhoVapid, cifrar, derivarChaves, enviarPush, gerarChavesVapid, interpretarStatus, jwtVapid, validarChaves,
} from './webpush'

const ASSUNTO = 'mailto:alertas@exemplo.com'
const dec = new TextDecoder()

/** Simula o navegador: par de chaves do aparelho + segredo auth. */
async function aparelho() {
  const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  return { par, p256dh: b64urlEncode(pub), auth: b64urlEncode(auth), pub, authBytes: auth }
}

/** Decifra como o navegador faria (RFC 8291), para conferir o que foi cifrado. */
async function decifrar(corpo: Uint8Array, ap: Awaited<ReturnType<typeof aparelho>>): Promise<string> {
  const salt = corpo.slice(0, 16)
  const rs = new DataView(corpo.buffer, corpo.byteOffset + 16, 4).getUint32(0)
  expect(rs).toBe(4096)
  const idlen = corpo[20]
  const asPublica = corpo.slice(21, 21 + idlen)
  const cifrado = corpo.slice(21 + idlen)
  const asKey = await crypto.subtle.importKey('raw', asPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ap.par.privateKey, 256))
  const { cek, nonce } = await derivarChaves(ecdh, ap.authBytes, ap.pub, asPublica, salt)
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
  const claro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, k, cifrado))
  expect(claro[claro.length - 1]).toBe(2)
  return dec.decode(claro.slice(0, -1))
}

describe('base64url', () => {
  it('ida e volta, sem = e com - _', () => {
    const b = new Uint8Array([251, 255, 190, 0, 1, 2, 3])
    const t = b64urlEncode(b)
    expect(t).not.toMatch(/[=+/]/)
    expect(Array.from(b64urlDecode(t))).toEqual(Array.from(b))
  })
  it('recusa lixo', () => {
    expect(() => b64urlDecode('abc$%')).toThrow()
  })
})

describe('chaves VAPID', () => {
  it('gera par no formato web-push e valida', async () => {
    const c = await gerarChavesVapid()
    expect(b64urlDecode(c.publica)).toHaveLength(65)
    expect(b64urlDecode(c.privada)).toHaveLength(32)
    expect(validarChaves({ ...c, assunto: ASSUNTO })).toBeNull()
  })
  it('aponta chave ou assunto errados', async () => {
    const c = await gerarChavesVapid()
    expect(validarChaves({ ...c, publica: c.privada, assunto: ASSUNTO })).toMatch(/pública/)
    expect(validarChaves({ ...c, privada: c.publica, assunto: ASSUNTO })).toMatch(/privada/)
    expect(validarChaves({ ...c, assunto: 'alertas@exemplo.com' })).toMatch(/SUBJECT/)
    expect(validarChaves({ ...c, assunto: undefined })).toMatch(/SUBJECT/)
  })
})

describe('JWT VAPID', () => {
  it('assina ES256 com aud/exp/sub e a assinatura confere com a chave pública', async () => {
    const c = { ...(await gerarChavesVapid()), assunto: ASSUNTO }
    const jwt = await jwtVapid(c, 'https://fcm.googleapis.com', 1_000_000)
    const [h, p, s] = jwt.split('.')
    expect(JSON.parse(dec.decode(b64urlDecode(h)))).toEqual({ typ: 'JWT', alg: 'ES256' })
    expect(JSON.parse(dec.decode(b64urlDecode(p)))).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_000_000 + 12 * 3600, sub: ASSUNTO })
    const sig = b64urlDecode(s)
    expect(sig).toHaveLength(64)
    const pub = await crypto.subtle.importKey('raw', b64urlDecode(c.publica), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, sig, new TextEncoder().encode(`${h}.${p}`))
    expect(ok).toBe(true)
  })
  it('cabeçalho vapid t=..., k=... e aud é a origem do endpoint', async () => {
    const c = { ...(await gerarChavesVapid()), assunto: ASSUNTO }
    const cab = await cabecalhoVapid(c, 'https://web.push.apple.com/abc/def?x=1')
    expect(cab).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/)
    expect(cab.endsWith(c.publica)).toBe(true)
    expect(audiencia('https://web.push.apple.com/abc/def?x=1')).toBe('https://web.push.apple.com')
    expect(() => audiencia('http://inseguro.exemplo/x')).toThrow()
  })
})

describe('criptografia aes128gcm', () => {
  it('o aparelho consegue decifrar a mensagem', async () => {
    const ap = await aparelho()
    const msg = JSON.stringify({ titulo: 'Boleto vence hoje', corpo: 'Fornecedor Exemplo · R$ 123,45', url: '#/contas' })
    const corpo = await cifrar(msg, ap)
    expect(corpo[20]).toBe(65)
    expect(await decifrar(corpo, ap)).toBe(msg)
  })
  it('cada envio usa salt e chave efêmera novos', async () => {
    const ap = await aparelho()
    const a = await cifrar('oi', ap)
    const b = await cifrar('oi', ap)
    expect(b64urlEncode(a)).not.toBe(b64urlEncode(b))
  })
  it('recusa chave de aparelho inválida e mensagem enorme', async () => {
    const ap = await aparelho()
    await expect(cifrar('x', { p256dh: b64urlEncode(new Uint8Array(10)), auth: ap.auth })).rejects.toThrow(/aparelho/)
    await expect(cifrar('x'.repeat(5000), ap)).rejects.toThrow(/grande/)
  })
})

describe('envio', () => {
  it('interpreta respostas do serviço de push', () => {
    expect(interpretarStatus(201)).toMatchObject({ ok: true, expirada: false })
    expect(interpretarStatus(410)).toMatchObject({ ok: false, expirada: true })
    expect(interpretarStatus(404)).toMatchObject({ expirada: true })
    expect(interpretarStatus(403).erro).toMatch(/VAPID/)
    expect(interpretarStatus(500)).toMatchObject({ ok: false, expirada: false })
  })
  it('monta a requisição certa (sem rede)', async () => {
    const c = { ...(await gerarChavesVapid()), assunto: ASSUNTO }
    const ap = await aparelho()
    let visto: { url: string; init: RequestInit } | null = null
    const fetcher = (async (url: string, init: RequestInit) => { visto = { url, init }; return new Response(null, { status: 201 }) }) as unknown as typeof fetch
    const r = await enviarPush(c, { endpoint: 'https://push.exemplo.com/x', p256dh: ap.p256dh, auth: ap.auth }, { titulo: 'Teste', corpo: 'ok', tag: 'teste' }, { urgente: true, fetcher })
    expect(r.ok).toBe(true)
    const h = visto!.init.headers as Record<string, string>
    expect(h['Content-Encoding']).toBe('aes128gcm')
    expect(h.Urgency).toBe('high')
    expect(h.TTL).toBe(String(12 * 3600))
    expect(h.Authorization).toMatch(/^vapid t=/)
    const corpo = new Uint8Array(visto!.init.body as ArrayBuffer)
    expect(JSON.parse(await decifrar(corpo, ap))).toMatchObject({ titulo: 'Teste' })
  })
  it('endpoint inválido vira erro sem lançar', async () => {
    const c = { ...(await gerarChavesVapid()), assunto: ASSUNTO }
    const ap = await aparelho()
    const r = await enviarPush(c, { endpoint: 'http://x', p256dh: ap.p256dh, auth: ap.auth }, { titulo: 'a', corpo: 'b' })
    expect(r.ok).toBe(false)
  })
})
