// Aviso na tela inicial (Diagnóstico): enquanto o caixa de hoje não for fechado,
// mostra um botão grande bem no topo pra não esquecer de fazer o fechamento do dia.
import { Link } from 'react-router-dom'
import { Notice } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'

/** 'fechado' = já fechou hoje; 'aberto' = tem caixa aberto; 'sem' = nem abriu ainda. */
async function estadoCaixaHoje(): Promise<'fechado' | 'aberto' | 'sem'> {
  if (isDemo()) return 'aberto'
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  const { data, error } = await supabase.from('caixa_fechamentos').select('status').eq('data', hoje).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return 'sem'
  return data.status === 'fechado' ? 'fechado' : 'aberto'
}

export function AvisoFecharCaixa() {
  const st = useAsync(estadoCaixaHoje, [])
  if (!st.data || st.data === 'fechado') return null // carregando, erro ou já fechado: não mostra
  const texto = st.data === 'sem'
    ? 'O caixa de hoje ainda não foi aberto. Registre o troco inicial e as movimentações do dia.'
    : 'O caixa de hoje ainda não foi fechado. No fim do expediente, conte a gaveta e feche o caixa.'
  return (
    <div style={{ marginTop: 14 }}>
      <Notice tone="red">
        <strong>🧾 {texto} </strong>
        <Link to="/caixa/fechamento">Abrir fechamento de caixa</Link>
      </Notice>
    </div>
  )
}
