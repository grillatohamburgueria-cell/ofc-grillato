// Texto simples do relatório de causa raiz (para copiar e colar).
import { dateBR, money } from '../../lib/format'
import type { Problema } from './motor'
import { REGRA_CONFIANCA, dadosUsados, todasLacunas } from './motor'
import type { EntradaDiagnostico } from './tipos'

const GRAU = { alto: 'Alto', medio: 'Médio', baixo: 'Baixo' } as const

export function relatorioTexto(e: EntradaDiagnostico, ps: Problema[]): string {
  const l: string[] = []
  l.push(`GRILLATO OS — Relatório de causa raiz (${dateBR(e.hoje)})`)
  if (e.demo) l.push('ATENÇÃO: DADOS DE EXEMPLO (modo demonstração). Não são números reais.')
  l.push('')
  if (!ps.length) l.push('Nenhum problema pôde ser identificado com os dados disponíveis. Veja as informações que faltam.')
  ps.forEach((p, i) => {
    l.push(`${i + 1}. ${p.problema}`)
    l.push(`   Valor envolvido: ${p.valor == null ? '— (não calculável com os dados atuais)' : money(p.valor) + (p.valorEstimado ? ' (estimativa)' : '')}`)
    l.push(`   Período: ${p.periodo}`)
    l.push('   Evidências:')
    for (const ev of p.evidencias) l.push(`   - ${ev}`)
    l.push(`   Causa provável: ${p.causaProvavel}`)
    l.push(`   Confiança: ${GRAU[p.confianca]} — ${p.motivoConfianca}`)
    l.push(`   Ação sugerida: ${p.acao}`)
    l.push(`   Impacto estimado: ${p.impacto ? p.impacto.descricao : 'não calculável com os dados atuais.'}`)
    l.push(`   Fonte: ${p.fontes.join(', ') || '—'}`)
    l.push('')
  })
  l.push(`Regra de confiança: ${REGRA_CONFIANCA}`)
  l.push('')
  l.push('DADOS USADOS')
  for (const d of dadosUsados(e)) l.push(`- ${d.nome}: ${d.ok ? `ok (${d.fontes.join(', ')})` : `não disponível${d.erro ? ` (${d.erro})` : ''}`}`)
  l.push('')
  l.push('INFORMAÇÕES QUE AINDA FALTAM')
  const lac = todasLacunas(e)
  if (!lac.length) l.push('- Nenhuma.')
  for (const x of lac) l.push(`- ${x.dado}: ${x.impacto} Como resolver: ${x.comoResolver}`)
  return l.join('\n')
}
