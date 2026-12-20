import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'
import { SUPABASE_URL_PADRAO } from './seguranca.config'

// Chave publicável: pode ficar no site. Os dados só são entregues para quem
// faz login, por causa das regras de acesso (RLS) do banco.
const url = import.meta.env.VITE_SUPABASE_URL ?? SUPABASE_URL_PADRAO
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_HpHzKUJ2aSwKqOUvkmt2Hw_uigTQDmK'

// Lido antes do cliente consumir o endereço: o link de "esqueci minha senha" volta com #...type=recovery.
export const veioDeRecuperacao = typeof location !== 'undefined' && /type=recovery/.test(location.hash)

// Fluxo "implicit" de propósito: o link de "esqueci minha senha" precisa funcionar
// mesmo aberto em outro aparelho (ex.: pedido no computador, e-mail aberto no
// celular). No fluxo PKCE o link só funciona no mesmo navegador que pediu.
// Depois de ler o link, o Supabase apaga os tokens do endereço (#...).
export const supabase = createClient<Database>(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
})

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type Views<T extends keyof Database['public']['Views']> = Database['public']['Views'][T]['Row']
