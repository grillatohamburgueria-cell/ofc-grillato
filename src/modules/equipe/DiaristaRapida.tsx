// Cadastro rápido de diarista: nome, diária, Pix (opcional) e dia da semana do pagamento, já preenchidos.
// Usado em Colaboradores e no Calendário (ao montar a escala).
import { useMemo, useState } from 'react'
import { Notice } from '../../ui/components'
import { isDemo } from '../../lib/demo'
import { salvarColaborador } from './api'
import { mesmoNome, sugestaoDiarista } from './diarista'
import { CORES, DOW_ORDEM, NOME_DOW, todoDia, type Colaborador } from './tipos'
import { Modal, lerNumero, mostrarNumero, useLocal } from './ui'

export function DiaristaRapida({ colabs, onClose, onSalvo }: {
  colabs: Colaborador[]
  onClose: () => void
  /** Pessoa criada ou reativada (já com id). */
  onSalvo: (c: Colaborador, texto: string) => void
}) {
  const [diariaSalva, setDiariaSalva] = useLocal<number | null>(isDemo() ? 'gos-equipe-diaria-padrao-demo' : 'gos-equipe-diaria-padrao-v1', null)
  const sug = useMemo(() => sugestaoDiarista(colabs, diariaSalva), [colabs, diariaSalva])
  const [nome, setNome] = useState('')
  const [diaria, setDiaria] = useState(mostrarNumero(sug.valor_diaria))
  const [pix, setPix] = useState('')
  const [dow, setDow] = useState(sug.dia_semana_pagamento == null ? '' : String(sug.dia_semana_pagamento))
  const [erro, setErro] = useState<string>()
  const [salvando, setSalvando] = useState(false)
  const repetido = mesmoNome(colabs, nome)

  const salvar = async () => {
    if (!nome.trim()) return setErro('Informe o nome.')
    const valor = lerNumero(diaria)
    if (diaria.trim() && (valor == null || valor < 0)) return setErro('Valor da diária inválido.')
    setSalvando(true)
    setErro(undefined)
    const usadas = new Set(colabs.filter((c) => c.ativo).map((c) => c.cor))
    const dados: Omit<Colaborador, 'id'> = {
      nome: nome.trim(), funcao: 'Diarista', vinculo: 'diarista', valor_diaria: valor, salario_mensal: null, dia_pagamento: null,
      pagamento_frequencia: 'semanal', dia_semana_pagamento: dow === '' ? null : Number(dow),
      chave_pix: pix.trim() || null, telefone: null, cor: CORES.find((c) => !usadas.has(c)) ?? CORES[colabs.length % CORES.length],
      ativo: true, observacoes: null,
    }
    try {
      const id = await salvarColaborador(dados)
      if (valor != null) setDiariaSalva(valor)
      onSalvo({ ...dados, id }, `${dados.nome} cadastrado(a) como diarista.`)
    } catch (e) { setErro((e as Error).message) } finally { setSalvando(false) }
  }

  const reativar = async (c: Colaborador) => {
    setSalvando(true)
    setErro(undefined)
    try {
      await salvarColaborador({ ...c, ativo: true })
      onSalvo({ ...c, ativo: true }, `${c.nome} voltou para a equipe.`)
    } catch (e) { setErro((e as Error).message) } finally { setSalvando(false) }
  }

  return (
    <Modal titulo="Diarista rápida" sub="Só o essencial. O resto dá para completar depois em Colaboradores." onClose={onClose}
      rodape={<>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Cadastrar'}</button>
      </>}>
      {erro && <Notice tone="red">{erro}</Notice>}
      {repetido && (
        <Notice tone={repetido.ativo ? 'info' : undefined}>
          {repetido.ativo
            ? <>Já tem <b>{repetido.nome}</b> ativo(a) na equipe. </>
            : <><b>{repetido.nome}</b> já trabalhou aqui e está desativado(a). </>}
          <button className="btn ghost eq-mini" onClick={() => (repetido.ativo ? onSalvo(repetido, `Usando ${repetido.nome}.`) : reativar(repetido))} disabled={salvando}>
            {repetido.ativo ? `Usar ${repetido.nome.split(' ')[0]}` : `Reativar ${repetido.nome.split(' ')[0]}`}
          </button>
        </Notice>
      )}
      <div className="eq-form">
        <label className="field eq-span">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" placeholder="Nome de quem vem trabalhar" /></label>
        <label className="field">Diária (R$)<input inputMode="decimal" value={diaria} onChange={(e) => setDiaria(e.target.value)} placeholder="Ex.: 70" /></label>
        <label className="field">Dia da semana do pagamento
          <select value={dow} onChange={(e) => setDow(e.target.value)}>
            <option value="">Sem dia fixo</option>
            {DOW_ORDEM.map((d) => <option key={d} value={d}>{NOME_DOW[d]}</option>)}
          </select>
        </label>
        <label className="field eq-span">Chave Pix (opcional)<input value={pix} onChange={(e) => setPix(e.target.value)} autoComplete="off" placeholder="CPF, telefone, e-mail ou chave aleatória" /></label>
      </div>
      <p className="eq-mute">
        Recebe por semana{dow !== '' ? `, ${todoDia(Number(dow))}` : ''}, pelos turnos marcados como presente.
        {' '}A diária fica lembrada neste aparelho para a próxima diarista.
      </p>
    </Modal>
  )
}
