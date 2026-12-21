// OPCIONAL: a função `alertas` já gera e guarda o par sozinha na primeira vez (ninguém vê a privada).
// Use este script só se quiser gerar as chaves à mão (ex.: para os Secrets):
//   node scripts/gerar-chaves-vapid.mjs mailto:seu-email@exemplo.com
// Só imprime na tela: NADA é gravado em arquivo. Nunca commite a chave privada.
// Formato igual ao da biblioteca web-push (pública 65 bytes, privada 32 bytes, base64url).
const assunto = process.argv[2] || ''
if (!/^(mailto:[^@\s]+@[^@\s]+|https:\/\/\S+)$/.test(assunto)) {
  console.error('Informe um contato: node scripts/gerar-chaves-vapid.mjs mailto:seu-email@exemplo.com')
  process.exit(1)
}
const b64url = (b) => Buffer.from(b).toString('base64url')
const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const publica = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)))
const privada = (await crypto.subtle.exportKey('jwk', par.privateKey)).d
const sql = (t) => `'${t.replace(/'/g, "''")}'`

console.log(`
Chaves geradas. Escolha UM dos jeitos de guardar (o 1 é o preferido).

1) Supabase → Edge Functions → Secrets (ou: supabase secrets set ...):
   VAPID_PUBLIC_KEY=${publica}
   VAPID_PRIVATE_KEY=${privada}
   VAPID_SUBJECT=${assunto}

2) Sem acesso aos Secrets: rodar no SQL Editor do Supabase (fica só no banco, schema seguranca,
   lido apenas pela função via fn_vapid_chaves; não entra na cópia de segurança):
   insert into seguranca.vapid_chaves (id, publica, privada, assunto)
   values (1, ${sql(publica)}, ${sql(privada)}, ${sql(assunto)})
   on conflict (id) do update set publica = excluded.publica, privada = excluded.privada,
     assunto = excluded.assunto, atualizado_em = now();

A chave pública não é segredo (o site pede à função). A PRIVADA não pode ir para o GitHub,
chat, e-mail ou print. Trocar as chaves depois obriga todo mundo a ativar os alertas de novo.
`)
