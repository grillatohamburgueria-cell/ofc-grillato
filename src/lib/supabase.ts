import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

// Chave publicável: pode ficar no site. Os dados só são entregues para quem
// faz login, por causa das regras de acesso (RLS) do banco.
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://xyyhydygqxvzqwoyllaj.supabase.co'
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_HpHzKUJ2aSwKqOUvkmt2Hw_uigTQDmK'

export const supabase = createClient<Database>(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
})

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
export type Views<T extends keyof Database['public']['Views']> = Database['public']['Views'][T]['Row']
