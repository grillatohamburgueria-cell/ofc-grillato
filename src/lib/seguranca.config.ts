// Configurações de segurança do GRILLATO OS. Este arquivo é lido pelo site
// e também pelo vite.config.ts (para montar a política de segurança, CSP).
// Nada aqui é segredo: tudo vai para o navegador de qualquer forma.

/** Endereço do projeto Supabase (o mesmo de src/lib/supabase.ts). */
export const SUPABASE_URL_PADRAO = 'https://xyyhydygqxvzqwoyllaj.supabase.co'

/**
 * CAPTCHA no login ("não sou um robô"). Desligado enquanto `siteKey` estiver vazio.
 *
 * Para ligar:
 * 1. Crie um site no Cloudflare Turnstile (gratuito) ou no hCaptcha e copie a
 *    "site key" (chave pública) e a "secret key" (chave secreta).
 * 2. No painel do Supabase: Authentication → Attack Protection → Enable CAPTCHA
 *    protection, escolha o mesmo provedor e cole a SECRET key lá (nunca aqui).
 * 3. Cole a SITE key abaixo, escolha o provedor e publique o site.
 * Faça os passos 2 e 3 juntos: com o CAPTCHA ligado só no Supabase, o login
 * deixa de funcionar até o site ser publicado com a site key.
 */
export const CAPTCHA: { provedor: 'turnstile' | 'hcaptcha'; siteKey: string } = {
  provedor: 'turnstile',
  siteKey: '',
}

/** Sai sozinho depois de tantos minutos sem mexer no sistema. */
export const MINUTOS_INATIVIDADE = 30
/** Aviso antes de sair por inatividade, em segundos. */
export const SEGUNDOS_AVISO = 60
