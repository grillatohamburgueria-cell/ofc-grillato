import { useState } from 'react'
import { Link } from 'react-router-dom'
import { isDemo } from '../../lib/demo'
import { Card, Notice, PageHead } from '../../ui/components'
import { consultarChave, FuncaoIndisponivel, importarFoto, importarQrCode, importarXml, type ResultadoImportacao } from './api'
import { chaveValida } from './regras'
import { erroTexto, SoGestor } from './ui'

type Aba = 'xml' | 'foto' | 'qr' | 'chave'
type Msg = { tone: 'ok' | 'red' | 'info'; texto: string; nfId?: string | null }

const lerTexto = (f: File) => f.text()
const lerBase64 = (f: File) => new Promise<string>((ok, erro) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1] ?? '')
  r.onerror = () => erro(new Error('Não foi possível ler o arquivo.'))
  r.readAsDataURL(f)
})

function explicar(r: ResultadoImportacao): Msg {
  if (r.status === 'duplicada') return { tone: 'info', texto: 'Esta nota já tinha sido importada antes. Nada foi duplicado.', nfId: r.nfId }
  if (r.status === 'commitada') return { tone: 'ok', texto: `Nota importada com ${r.itens ?? '?'} itens, todos reconhecidos: já entrou no estoque.`, nfId: r.nfId }
  return { tone: 'ok', texto: `Nota importada com ${r.itens ?? '?'} itens. ${r.pendentes ?? '?'} precisam ser ligados a um insumo antes de entrar no estoque.${r.aviso ? ` ${r.aviso}.` : ''}`, nfId: r.nfId }
}

export default function Importar() {
  return <SoGestor><Tela /></SoGestor>
}

function Tela() {
  const [aba, setAba] = useState<Aba>('xml')
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [qr, setQr] = useState('')
  const [chave, setChave] = useState('')

  const rodar = async (f: () => Promise<Msg[]>) => {
    setOcupado(true); setMsgs([])
    try { setMsgs(await f()) } catch (e) {
      setMsgs([{ tone: e instanceof FuncaoIndisponivel ? 'info' : 'red', texto: erroTexto(e) }])
    } finally { setOcupado(false) }
  }
  const xml = (files: FileList | null) => files?.length && rodar(async () => {
    const out: Msg[] = []
    for (const f of Array.from(files).slice(0, 20)) {
      if (f.size > 2_000_000) { out.push({ tone: 'red', texto: `${f.name}: arquivo grande demais (máximo 2 MB).` }); continue }
      try { const m = explicar(await importarXml(await lerTexto(f))); out.push({ ...m, texto: `${f.name}: ${m.texto}` }) } catch (e) {
        if (e instanceof FuncaoIndisponivel) throw e
        out.push({ tone: 'red', texto: `${f.name}: ${erroTexto(e)}` })
      }
    }
    return out
  })
  const foto = (files: FileList | null) => files?.[0] && rodar(async () => {
    const f = files[0]
    if (f.size > 10_000_000) throw new Error('Foto grande demais (máximo 10 MB). Tire outra com menos zoom.')
    return [explicar(await importarFoto(await lerBase64(f), f.type || 'image/jpeg'))]
  })

  return (
    <div className="cp">
      <PageHead title="Importar nota" sub={<>A nota entra como “esperando”: depois é só ligar os itens novos aos insumos. <Link to="/compras/notas">Voltar às notas</Link></>} />
      {isDemo() && <Notice tone="info">No modo demonstração nenhuma nota é importada: os botões mostram só como funciona.</Notice>}
      <Card>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={aba === 'xml'} onClick={() => setAba('xml')}>Arquivo XML</button>
          <button role="tab" aria-selected={aba === 'foto'} onClick={() => setAba('foto')}>Foto da nota</button>
          <button role="tab" aria-selected={aba === 'qr'} onClick={() => setAba('qr')}>QR Code do cupom</button>
          <button role="tab" aria-selected={aba === 'chave'} onClick={() => setAba('chave')}>Chave de acesso</button>
        </div>
        {aba === 'xml' && (
          <div className="cp-imp">
            <p>O jeito mais confiável. O fornecedor manda o XML por e-mail junto com a nota (arquivo terminado em <b>.xml</b>). Pode escolher vários.</p>
            <label className="btn cp-arquivo">Escolher arquivo(s) XML<input type="file" accept=".xml,text/xml,application/xml" multiple disabled={ocupado} onChange={(e) => { void xml(e.target.files); e.target.value = '' }} /></label>
          </div>
        )}
        {aba === 'foto' && (
          <div className="cp-imp">
            <p>Tire uma foto da nota (DANFE) ou do cupom, reta e com boa luz. A leitura é feita por IA: confira os números depois.</p>
            <label className="btn cp-arquivo">Tirar foto / escolher imagem<input type="file" accept="image/*,application/pdf" capture="environment" disabled={ocupado} onChange={(e) => { void foto(e.target.files); e.target.value = '' }} /></label>
          </div>
        )}
        {aba === 'qr' && (
          <div className="cp-imp">
            <p>Para cupom de mercado/atacado (NFC-e). Use um leitor de código ou cole o endereço lido do QR Code.</p>
            <label className="field"><span>Conteúdo do QR Code</span><input value={qr} onChange={(e) => setQr(e.target.value)} placeholder="https://...fazenda...gov.br/...?p=..." /></label>
            <button className="btn" disabled={ocupado || !qr.trim()} onClick={() => rodar(async () => { const m = explicar(await importarQrCode(qr.trim())); setQr(''); return [m] })}>Importar cupom</button>
          </div>
        )}
        {aba === 'chave' && (
          <div className="cp-imp">
            <p>Confere se uma NF-e emitida para a loja já está disponível, pela chave de 44 números. <b>Esta opção não importa a nota</b>: para importar, use o XML ou a foto.</p>
            <label className="field"><span>Chave de acesso</span><input value={chave} inputMode="numeric" onChange={(e) => setChave(e.target.value)} placeholder="44 números" /></label>
            {chave.replace(/\D/g, '').length === 44 && !chaveValida(chave) && <Notice tone="red">A chave tem 44 números, mas o último (dígito verificador) não confere. Algum número foi digitado errado.</Notice>}
            <button className="btn" disabled={ocupado || !chaveValida(chave)} onClick={() => rodar(async () => {
              const r = await consultarChave(chave.replace(/\D/g, ''))
              return [{ tone: r.encontrada ? 'ok' : 'info', texto: r.detalhe }]
            })}>Consultar</button>
          </div>
        )}
        {ocupado && <p className="cp-legenda" role="status">Enviando… pode levar alguns segundos.</p>}
        {msgs.map((m, k) => (
          <Notice key={k} tone={m.tone}>{m.texto} {m.nfId && <Link to={`/compras/notas/${m.nfId}`}>Abrir a nota</Link>}</Notice>
        ))}
      </Card>
    </div>
  )
}
