// DADOS DE EXEMPLO da Vigilância sanitária (só no modo demonstração) e listas sugeridas.
// Nomes de pessoas, fornecedores e números são inventados. As periodicidades sugeridas são um
// ponto de partida comum, NÃO regra oficial: confira com a vigilância sanitária da sua cidade.
import { addDays, today } from '../../lib/format'
import type { Documento, Equipamento, Leitura, Manutencao, RegistroLimpeza, RegistroManutencao, Tabelas, TarefaLimpeza } from './api'
import { dentroDaFaixa, diaOperacao, somarMeses, type Frequencia, type Turno } from './regras'

export const TAREFAS_SUGERIDAS: { nome: string; area: string; frequencia: Frequencia }[] = [
  { nome: 'Bancadas e tábuas (lavar e sanitizar)', area: 'Cozinha', frequencia: 'diaria' },
  { nome: 'Chapa e fritadeira', area: 'Cozinha', frequencia: 'diaria' },
  { nome: 'Piso e ralos', area: 'Cozinha', frequencia: 'diaria' },
  { nome: 'Lixeiras (lavar)', area: 'Cozinha', frequencia: 'diaria' },
  { nome: 'Geladeiras por dentro', area: 'Armazenamento', frequencia: 'semanal' },
  { nome: 'Paredes e azulejos', area: 'Cozinha', frequencia: 'semanal' },
  { nome: 'Estoque seco (prateleiras)', area: 'Armazenamento', frequencia: 'quinzenal' },
  { nome: 'Freezer (degelo e limpeza)', area: 'Armazenamento', frequencia: 'mensal' },
  { nome: 'Luminárias e teto', area: 'Cozinha', frequencia: 'mensal' },
]

export const MANUTENCOES_SUGERIDAS: { nome: string; periodicidade_meses: number }[] = [
  { nome: 'Limpeza da coifa e dutos', periodicidade_meses: 3 },
  { nome: 'Troca do filtro da coifa', periodicidade_meses: 3 },
  { nome: 'Dedetização e desratização', periodicidade_meses: 6 },
  { nome: 'Limpeza da caixa d’água', periodicidade_meses: 6 },
  { nome: 'Calibração do termômetro', periodicidade_meses: 12 },
  { nome: 'Troca do filtro do bebedouro/purificador', periodicidade_meses: 6 },
  { nome: 'Revisão das geladeiras (borrachas e gás)', periodicidade_meses: 12 },
]

/** Gerador pseudoaleatório determinístico (os exemplos não mudam a cada recarga). */
function sorteio(semente: number) {
  let s = semente
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 }
}

export function demoInicial(): { [K in keyof Tabelas]: Tabelas[K][] } {
  const hoje = diaOperacao(new Date())
  const equipamentos: Equipamento[] = [
    { id: 'dq-geladeira', nome: 'Geladeira 1 (carnes)', tipo: 'geladeira', modo: 'refrigeracao', temp_min: 0, temp_max: 4, ordem: 0, ativo: true },
    { id: 'dq-balcao', nome: 'Balcão da montagem', tipo: 'balcao', modo: 'refrigeracao', temp_min: 0, temp_max: 5, ordem: 1, ativo: true },
    { id: 'dq-freezer', nome: 'Freezer horizontal', tipo: 'freezer', modo: 'congelamento', temp_min: null, temp_max: -18, ordem: 2, ativo: true },
  ]
  const nomes = ['Exemplo Ana', 'Exemplo Bruno', 'Exemplo Carla']
  const r = sorteio(42)
  const leituras: Leitura[] = []
  const agora = new Date()
  for (let i = 27; i >= 0; i--) {
    const data = addDays(hoje, -i)
    const dia = new Date(`${data}T12:00:00`).getDay()
    if (dia === 1) continue // segunda: loja fechada no exemplo
    for (const t of ['abertura', 'fechamento'] as Turno[]) {
      if (i === 0 && (t === 'fechamento' || agora.getHours() < 18)) continue // hoje: só a abertura, depois das 18h
      if (i === 9 && t === 'fechamento') continue // um dia esquecido, para aparecer em branco na planilha
      for (const e of equipamentos) {
        if (i === 0 && e.id === 'dq-freezer') continue // hoje: freezer ainda sem leitura
        const base = e.modo === 'congelamento' ? -20 : 2.5
        let valor = Math.round((base + (r() - 0.5) * 3) * 10) / 10
        let acao: string | null = null
        if (i === 6 && e.id === 'dq-balcao' && t === 'fechamento') { valor = 8.5; acao = 'Porta ficou mal fechada. Fechei, conferi a borracha e medi de novo em 30 min: 4 °C.' }
        const faixa = { min: e.temp_min, max: e.temp_max }
        const h = t === 'abertura' ? 18 : 23
        leituras.push({
          id: `dl-${data}-${t}-${e.id}`, equipamento_id: e.id, data, turno: t, valor, faixa_min: e.temp_min, faixa_max: e.temp_max,
          fora_faixa: !dentroDaFaixa(valor, faixa), acao_corretiva: acao, feito_por: nomes[(i + (t === 'abertura' ? 0 : 1)) % 3],
          registrado_em: new Date(`${data}T${h}:${String(10 + Math.floor(r() * 40)).padStart(2, '0')}:00`).toISOString(),
        })
      }
    }
  }
  const tarefas: TarefaLimpeza[] = TAREFAS_SUGERIDAS.map((x, i) => ({ id: `dt-${i}`, ...x, instrucao: i === 0 ? 'Água e detergente, enxaguar, borrifar álcool 70% ou solução clorada e deixar secar.' : null, ordem: i, ativo: true }))
  const regLimpeza: RegistroLimpeza[] = []
  const passo: Record<Frequencia, number> = { diaria: 1, semanal: 7, quinzenal: 15, mensal: 30 }
  tarefas.forEach((t, k) => {
    const atraso = k === 2 ? 2 : k === 5 ? 9 : k === 7 ? 40 : 1 // alguns atrasados, para mostrar os alertas
    for (let d = atraso; d <= 60; d += passo[t.frequencia]) {
      const data = addDays(hoje, -d)
      regLimpeza.push({ id: `dr-${k}-${d}`, tarefa_id: t.id, data, feito_por: nomes[(k + d) % 3], feito_em: new Date(`${data}T23:${String(10 + k).padStart(2, '0')}:00`).toISOString(), observacao: null })
    }
  })
  const manut: Manutencao[] = MANUTENCOES_SUGERIDAS.slice(0, 5).map((m, i) => ({ id: `dm-${i}`, ...m, equipamento: i < 2 ? 'Coifa' : i === 4 ? 'Termômetro tipo espeto' : null, primeira_data: null, aviso_dias: 15, fornecedor: i === 2 ? 'Exemplo Dedetizadora' : null, observacao: null, ativo: true }))
  const ultimas = [-80, -95, -170, -200, -300] // dias atrás em que foram feitas
  const regManut: RegistroManutencao[] = ultimas.map((d, i) => ({ id: `dmr-${i}`, manutencao_id: `dm-${i}`, data: addDays(today(), d), custo: [180, 60, 250, 220, 90][i], fornecedor: i === 2 ? 'Exemplo Dedetizadora' : i === 3 ? 'Exemplo Hidráulica' : null, observacao: null }))
  const docs: Documento[] = [
    { id: 'dd-1', tipo: 'alvara', nome: 'Alvará de funcionamento', pessoa: null, numero: 'EX-0001/2026', emissao: addDays(today(), -200), validade: somarMeses(today(), 5), aviso_dias: 60, observacao: null, ativo: true },
    { id: 'dd-2', tipo: 'licenca_sanitaria', nome: 'Licença sanitária', pessoa: null, numero: 'EX-VS-123', emissao: addDays(today(), -340), validade: addDays(today(), 25), aviso_dias: 60, observacao: 'Pedir renovação com antecedência.', ativo: true },
    { id: 'dd-3', tipo: 'dedetizacao', nome: 'Certificado de dedetização', pessoa: null, numero: null, emissao: addDays(today(), -170), validade: addDays(today(), 12), aviso_dias: 15, observacao: null, ativo: true },
    { id: 'dd-4', tipo: 'aso', nome: 'ASO', pessoa: 'Exemplo Ana', numero: null, emissao: addDays(today(), -100), validade: addDays(today(), 265), aviso_dias: 30, observacao: null, ativo: true },
    { id: 'dd-5', tipo: 'aso', nome: 'ASO', pessoa: 'Exemplo Bruno', numero: null, emissao: addDays(today(), -370), validade: addDays(today(), -5), aviso_dias: 30, observacao: null, ativo: true },
  ]
  return {
    equipamentos_frio: equipamentos, leituras_temperatura: leituras, limpeza_tarefas: tarefas, limpeza_registros: regLimpeza,
    manutencoes: manut, manutencoes_registros: regManut, documentos_validade: docs,
  }
}
