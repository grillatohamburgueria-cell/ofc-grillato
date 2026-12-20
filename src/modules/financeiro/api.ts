// Implementação do contrato FinanceiroApi (ver src/domain/contratos.ts).
// Responsável: agente financeiro.
import type { FinanceiroApi } from '../../domain/contratos'

const todo = (n: string) => () => { throw new Error(`financeiro.${n} ainda não implementado`) }

export const financeiro: FinanceiroApi = {
  resumo: todo('resumo') as FinanceiroApi['resumo'],
  movimentos: todo('movimentos') as FinanceiroApi['movimentos'],
  projetar: todo('projetar') as FinanceiroApi['projetar'],
  dataCaixaNegativo: todo('dataCaixaNegativo') as FinanceiroApi['dataCaixaNegativo'],
}
