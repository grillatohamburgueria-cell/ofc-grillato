// Listas sugeridas e DADOS DE EXEMPLO do módulo Operação.
// As validades abaixo são um ponto de partida conservador, NÃO uma regra oficial:
// confira com o responsável técnico ou a vigilância sanitária da sua cidade e ajuste na tela.
import { addDays, today } from '../../lib/format'
import type { Conservacao, PresetEtiqueta, VendaItem } from './regras'

type Base = Omit<PresetEtiqueta, 'id' | 'ordem'>
const pre = (nome: string, conservacao: Conservacao, validadeHoras: number, temperatura: string | null, observacao: string | null = null): Base => ({ nome, conservacao, validadeHoras, temperatura, observacao })

export const PRESETS_SUGERIDOS: Base[] = [
  pre('Blend moldado (cru)', 'refrigerado', 48, '0 a 4 °C'),
  pre('Blend moldado (cru)', 'congelado', 24 * 30, '-18 °C ou menos', 'Descongelar na geladeira, nunca em temperatura ambiente'),
  pre('Bacon pré-assado', 'refrigerado', 72, '0 a 4 °C'),
  pre('Molho com maionese', 'refrigerado', 24, '0 a 4 °C'),
  pre('Cebola caramelizada', 'refrigerado', 72, '0 a 4 °C'),
  pre('Salada higienizada (alface, tomate)', 'refrigerado', 24, '0 a 5 °C'),
  pre('Queijo fatiado (embalagem aberta)', 'refrigerado', 72, '0 a 5 °C'),
  pre('Pão (pacote aberto)', 'ambiente', 48, null, 'Local seco e fechado'),
  pre('Batata congelada (pacote aberto)', 'congelado', 24 * 30, '-18 °C ou menos'),
]

export const CHECKLIST_SUGERIDO: { turno: 'abertura' | 'fechamento'; texto: string }[] = [
  { turno: 'abertura', texto: 'Conferir temperatura da geladeira (até 5 °C) e do freezer (-18 °C ou menos)' },
  { turno: 'abertura', texto: 'Retirar e descartar itens com validade vencida' },
  { turno: 'abertura', texto: 'Ligar chapa e fritadeira; conferir o nível e a cor do óleo' },
  { turno: 'abertura', texto: 'Higienizar bancadas, tábuas e utensílios' },
  { turno: 'abertura', texto: 'Separar a produção do dia (blends, molhos, saladas) e etiquetar' },
  { turno: 'abertura', texto: 'Conferir embalagens, sacolas e guardanapos' },
  { turno: 'abertura', texto: 'Abrir a loja no iFood e no Anota Aí' },
  { turno: 'fechamento', texto: 'Fechar a loja no iFood e no Anota Aí' },
  { turno: 'fechamento', texto: 'Guardar e etiquetar o que sobrou da produção' },
  { turno: 'fechamento', texto: 'Desligar chapa, fritadeira e gás' },
  { turno: 'fechamento', texto: 'Limpar chapa, coifa e fritadeira' },
  { turno: 'fechamento', texto: 'Lavar louça e higienizar bancadas e chão' },
  { turno: 'fechamento', texto: 'Retirar o lixo' },
  { turno: 'fechamento', texto: 'Conferir portas da geladeira e do freezer fechadas' },
]

/** Vendas de exemplo para os produtos de exemplo do módulo CMV (últimas 10 semanas, terça a sábado). */
export function vendasDemo(): VendaItem[] {
  const hoje = today()
  const out: VendaItem[] = []
  const base: [string, number][] = [['dp-smash', 6], ['dp-duplo', 4], ['dp-casa', 3], ['dp-bacon', 3], ['dp-batata', 5], ['dp-refri', 4], ['dp-milk', 1]]
  for (let i = 1; i <= 70; i++) {
    const data = addDays(hoje, -i)
    const dia = new Date(`${data}T12:00:00`).getDay()
    if (dia === 0 || dia === 1) continue // fechado domingo e segunda (exemplo)
    const pico = dia === 5 || dia === 6 ? 2 : 1
    for (const [produtoId, q] of base) {
      const variacao = ((i * 7 + produtoId.length * 3) % 5) - 2 // -2..2, determinístico
      const quantidade = Math.max(0, q * pico + variacao)
      if (quantidade) out.push({ data, produtoId, quantidade })
    }
  }
  return out
}
