// Regras dos alertas no celular. Tudo puro (sem banco, sem rede, sem fuso do servidor):
// a função recebe a data/hora de São Paulo já calculada. Testado em regras.test.ts.
//
// Cada alerta é um GRUPO com ITENS. Cada item tem uma chave; a mesma chave não é enviada
// duas vezes no mesmo dia para o mesmo aparelho (tabela alertas_enviados).

// ───────────── Tipos ─────────────

/** Tipos que a pessoa liga/desliga por aparelho (prefs). */
export type TipoAlerta = "boletos" | "boleto_novo" | "caixa" | "temperatura" | "limpeza" | "documentos" | "estoque" | "ifood";
export const TIPOS: TipoAlerta[] = ["boletos", "boleto_novo", "caixa", "temperatura", "limpeza", "documentos", "estoque", "ifood"];
/** Alertas da cozinha: os únicos que o operador recebe. */
export const TIPOS_COZINHA: TipoAlerta[] = ["temperatura", "limpeza"];

export type Grupo =
  | "venc_hoje" | "venc_amanha" | "atrasados" | "boleto_novo" | "caixa"
  | "temp_fora" | "temp_atrasada" | "limpeza" | "documentos" | "estoque" | "estoque_baixo" | "ifood_relatorio";

export const TIPO_DO_GRUPO: Record<Grupo, TipoAlerta> = {
  venc_hoje: "boletos", venc_amanha: "boletos", atrasados: "boletos", boleto_novo: "boleto_novo", caixa: "caixa",
  temp_fora: "temperatura", temp_atrasada: "temperatura", limpeza: "limpeza", documentos: "documentos", estoque: "estoque",
  estoque_baixo: "estoque",
  ifood_relatorio: "ifood",
};

export type Item = { chave: string; texto: string; valor?: number };
export type Alerta = { grupo: Grupo; itens: Item[] };

/** "geral" = rotina das 08:10 e 18:10; "temperatura" = conferência de hora em hora. */
export type Rodada = "geral" | "temperatura";

export type Agora = { dia: string; hora: number; minuto: number };

export type Conta = { id: string; descricao: string; valor: number; data_vencimento: string; status: string; origem: string | null; criado_dia: string | null };
export type Equipamento = { id: string; nome: string; ativo: boolean };
export type Turno = "abertura" | "fechamento";
export type Leitura = { id: string; equipamento_id: string; data: string; turno: Turno; valor: number; fora_faixa: boolean; registrado_em: string };
export type Frequencia = "diaria" | "semanal" | "quinzenal" | "mensal";
export type TarefaLimpeza = { id: string; nome: string; frequencia: Frequencia; ativo: boolean; ultima: string | null };
export type Documento = { id: string; nome: string; pessoa: string | null; validade: string | null; aviso_dias: number; ativo: boolean };
export type InsumoBaixo = { id: string; nome: string; estoque: number; minimo: number; unidade: string };

export type Dados = {
  agora: Agora;
  contas: Conta[];                 // só aberto/atrasado
  saldoEmpresa: number | null;     // soma das contas da empresa (sem pessoal e cartão); null = não há
  equipamentos: Equipamento[];
  leituras: Leitura[];             // dia de operação atual e anterior
  limpeza: TarefaLimpeza[];
  documentos: Documento[];
  ultimaContagem: string | null;   // dia (SP) da última contagem finalizada
  estoqueBaixo?: InsumoBaixo[];     // insumos com estoque_atual <= estoque_minimo
  /** Meses (YYYY-MM-01) com relatório do iFood importado; null = não deu para saber (tabela ainda não existe). */
  ifoodImportados?: string[] | null;
};

// ───────────── Datas (texto YYYY-MM-DD, sem fuso) ─────────────

export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
}
function somarMeses(dia: string, meses: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m - 1 + meses + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + meses, Math.min(d, ultimo))).toISOString().slice(0, 10);
}
export const dataBR = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
export function reais(v: number): string {
  const s = Math.abs(v).toFixed(2).split(".");
  return `${v < 0 ? "-" : ""}R$ ${s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${s[1]}`;
}

/** Data e hora em São Paulo (o servidor roda em UTC). */
export function agoraEmSaoPaulo(d = new Date()): Agora {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) % 24, minuto: Number(p.minute) };
}

/** Até 5h da manhã ainda é o dia de operação anterior (a loja fecha depois da meia-noite). */
export const HORA_VIRADA = 5;
export function diaOperacao(a: Agora): string {
  return a.hora < HORA_VIRADA ? somarDias(a.dia, -1) : a.dia;
}

// ───────────── Boletos ─────────────

export function alertasBoletos(contas: Conta[], hoje: string): Alerta[] {
  const amanha = somarDias(hoje, 1);
  const pend = contas.filter((c) => c.status === "aberto" || c.status === "atrasado");
  const item = (prefixo: string, c: Conta): Item => ({ chave: `${prefixo}:${c.id}`, texto: `${c.descricao} · ${reais(c.valor)}`, valor: c.valor });
  const out: Alerta[] = [
    { grupo: "atrasados", itens: pend.filter((c) => c.data_vencimento < hoje).map((c) => ({ ...item("atrasado", c), texto: `${c.descricao} · ${reais(c.valor)} (venceu ${dataBR(c.data_vencimento)})` })) },
    { grupo: "venc_hoje", itens: pend.filter((c) => c.data_vencimento === hoje).map((c) => item("hoje", c)) },
    { grupo: "venc_amanha", itens: pend.filter((c) => c.data_vencimento === amanha).map((c) => item("amanha", c)) },
    { grupo: "boleto_novo", itens: contas.filter((c) => c.origem === "email_dda" && c.criado_dia === hoje).map((c) => ({ ...item("novo", c), texto: `${c.descricao} · ${reais(c.valor)} · vence ${dataBR(c.data_vencimento)}` })) },
  ];
  return out.filter((a) => a.itens.length);
}

// ───────────── Caixa projetado ─────────────

export type DiaCaixa = { dia: string; saldo: number };

/**
 * Saldo dia a dia por 7 dias: saldo das contas da empresa menos as contas a pagar pendentes.
 * Vencidas entram hoje. NÃO conta vendas e repasses que ainda vão cair (visão prudente).
 */
export function projetarCaixa(saldo: number, contas: Conta[], hoje: string, dias = 7): DiaCaixa[] {
  const fim = somarDias(hoje, dias);
  const saida = new Map<string, number>();
  for (const c of contas) {
    if (c.status !== "aberto" && c.status !== "atrasado") continue;
    const d = c.data_vencimento < hoje ? hoje : c.data_vencimento;
    if (d > fim) continue;
    saida.set(d, (saida.get(d) ?? 0) + Math.abs(c.valor));
  }
  const out: DiaCaixa[] = [];
  let s = saldo;
  for (let i = 0; i <= dias; i++) {
    const d = somarDias(hoje, i);
    s = Math.round((s - (saida.get(d) ?? 0)) * 100) / 100;
    out.push({ dia: d, saldo: s });
  }
  return out;
}

export function alertaCaixa(saldo: number | null, contas: Conta[], hoje: string): Alerta | null {
  if (saldo == null) return null; // sem saldo cadastrado não dá para afirmar nada
  const p = projetarCaixa(saldo, contas, hoje);
  const primeiro = p.find((d) => d.saldo < 0);
  if (!primeiro) return null;
  const menor = p.reduce((m, d) => (d.saldo < m.saldo ? d : m));
  const quando = primeiro.dia === hoje ? "hoje" : `em ${dataBR(primeiro.dia)}`;
  return {
    grupo: "caixa",
    itens: [{ chave: `caixa:${primeiro.dia}`, texto: `Pode ficar negativo ${quando}. Falta até ${reais(-menor.saldo)} (sem contar vendas que ainda vão cair).`, valor: menor.saldo }],
  };
}

// ───────────── Temperatura ─────────────

export const PRAZO: Record<Turno, string> = { abertura: "19:00", fechamento: "23:59" };

/** O prazo da leitura já passou? (comparação de texto "YYYY-MM-DD HH:MM" no horário de SP) */
export function prazoPassou(dia: string, turno: Turno, a: Agora): boolean {
  const [h, m] = PRAZO[turno].split(":").map(Number);
  const diaPrazo = h < HORA_VIRADA ? somarDias(dia, 1) : dia;
  const prazo = `${diaPrazo} ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const agora = `${a.dia} ${String(a.hora).padStart(2, "0")}:${String(a.minuto).padStart(2, "0")}`;
  return agora > prazo;
}

function ultima(leituras: Leitura[], equip: string, dia: string, turno: Turno): Leitura | null {
  let r: Leitura | null = null;
  for (const l of leituras) if (l.equipamento_id === equip && l.data === dia && l.turno === turno && (!r || l.registrado_em > r.registrado_em)) r = l;
  return r;
}

const fmtTemp = (v: number) => `${String(v).replace(".", ",")} °C`;

/**
 * Fora da faixa: a leitura mais nova do turno ainda está fora (se mediram de novo e voltou, não avisa).
 * Atrasada: passou do prazo e não há leitura. `incluirOntem` confere o fechamento do dia anterior.
 */
export function alertasTemperatura(d: Pick<Dados, "agora" | "equipamentos" | "leituras">, incluirOntem: boolean): Alerta[] {
  const dia = diaOperacao(d.agora);
  const ativos = d.equipamentos.filter((e) => e.ativo);
  const fora: Item[] = [];
  const atrasadas: Item[] = [];
  const conferir: [string, Turno][] = [[dia, "abertura"], [dia, "fechamento"]];
  if (incluirOntem) conferir.push([somarDias(dia, -1), "fechamento"]);
  for (const e of ativos) {
    for (const [dd, t] of conferir) {
      const l = ultima(d.leituras, e.id, dd, t);
      if (l?.fora_faixa) fora.push({ chave: `temp_fora:${l.id}`, texto: `${e.nome}: ${fmtTemp(l.valor)} (${t})` });
      else if (!l && prazoPassou(dd, t, d.agora)) {
        atrasadas.push({ chave: `temp_atrasada:${e.id}:${dd}:${t}`, texto: `${e.nome}: falta a leitura de ${t}${dd !== dia ? ` de ${dataBR(dd)}` : ""}` });
      }
    }
  }
  const out: Alerta[] = [];
  if (fora.length) out.push({ grupo: "temp_fora", itens: fora });
  if (atrasadas.length) out.push({ grupo: "temp_atrasada", itens: atrasadas });
  return out;
}

// ───────────── Limpeza ─────────────

export function proximaLimpeza(ultimaFeita: string, f: Frequencia): string {
  if (f === "diaria") return somarDias(ultimaFeita, 1);
  if (f === "semanal") return somarDias(ultimaFeita, 7);
  if (f === "quinzenal") return somarDias(ultimaFeita, 15);
  return somarMeses(ultimaFeita, 1);
}

/** Atrasadas sempre; as que vencem hoje só à noite (depois das 17h). Nunca feitas não avisam (podem ser novas). */
export function alertaLimpeza(tarefas: TarefaLimpeza[], a: Agora): Alerta | null {
  const dia = diaOperacao(a);
  const itens: Item[] = [];
  for (const t of tarefas) {
    if (!t.ativo || !t.ultima || t.ultima === dia) continue;
    const prox = proximaLimpeza(t.ultima, t.frequencia);
    if (prox < dia) itens.push({ chave: `limpeza:${t.id}`, texto: `${t.nome} (atrasada desde ${dataBR(prox)})` });
    else if (prox === dia && a.hora >= 17) itens.push({ chave: `limpeza:${t.id}`, texto: `${t.nome} (fazer hoje)` });
  }
  return itens.length ? { grupo: "limpeza", itens } : null;
}

// ───────────── Documentos ─────────────

/** Dias em que um documento avisa (para não avisar todo dia por 30 dias). */
export function avisaDocumentoHoje(dias: number, avisoDias: number): boolean {
  if (dias < 0) return (-dias) % 7 === 1; // vencido: no dia seguinte e depois uma vez por semana
  if (dias > avisoDias) return false;
  return dias === avisoDias || [30, 15, 7, 3, 1, 0].includes(dias);
}

export function alertaDocumentos(docs: Documento[], hoje: string): Alerta | null {
  const itens: Item[] = [];
  for (const doc of docs) {
    if (!doc.ativo || !doc.validade) continue;
    const dias = diasEntre(hoje, doc.validade);
    if (!avisaDocumentoHoje(dias, doc.aviso_dias)) continue;
    const quando = dias < 0 ? `venceu em ${dataBR(doc.validade)}` : dias === 0 ? "vence hoje" : `vence em ${dias} dia${dias === 1 ? "" : "s"}`;
    itens.push({ chave: `doc:${doc.id}`, texto: `${doc.nome}${doc.pessoa ? ` (${doc.pessoa})` : ""}: ${quando}` });
  }
  return itens.length ? { grupo: "documentos", itens } : null;
}

// ───────────── Estoque ─────────────

export const DIAS_CONTAGEM = 8;
export function alertaEstoque(ultimaContagem: string | null, hoje: string): Alerta | null {
  if (ultimaContagem && diasEntre(ultimaContagem, hoje) <= DIAS_CONTAGEM) return null;
  const texto = ultimaContagem
    ? `A última contagem de estoque finalizada foi em ${dataBR(ultimaContagem)} (${diasEntre(ultimaContagem, hoje)} dias).`
    : "Nenhuma contagem de estoque foi finalizada ainda.";
  return { grupo: "estoque", itens: [{ chave: "estoque", texto }] };
}

const fmtQtd = (n: number) => (Math.round(n * 1000) / 1000).toString().replace(".", ",");

/** Insumos que chegaram ao estoque mínimo (ou abaixo). Avisa 1x por dia por aparelho. */
export function alertaEstoqueBaixo(itens: InsumoBaixo[] = []): Alerta | null {
  if (!itens.length) return null;
  const out: Item[] = itens.map((i) => ({
    chave: `estoque_baixo:${i.id}`,
    texto: `${i.nome}: ${fmtQtd(i.estoque)} ${i.unidade} (mínimo ${fmtQtd(i.minimo)})`,
  }));
  return { grupo: "estoque_baixo", itens: out };
}

// ───────────── Relatório mensal do iFood ─────────────

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Mês anterior ao dia (YYYY-MM-01). */
export function mesAnterior(dia: string): string {
  const y = Number(dia.slice(0, 4)), m = Number(dia.slice(5, 7)) - 1;
  return m === 0 ? `${y - 1}-12-01` : `${y}-${String(m).padStart(2, "0")}-01`;
}

/** Do dia 1 ao 7 de cada mês, se o relatório do iFood do mês anterior não foi enviado. Igual a lembreteIfood() no app. */
export function alertaIfood(importados: string[] | null | undefined, hoje: string): Alerta | null {
  if (importados == null) return null; // sem a tabela, não dá para afirmar nada
  if (Number(hoje.slice(8, 10)) > 7) return null;
  const ant = mesAnterior(hoje);
  if (importados.some((m) => m.slice(0, 7) === ant.slice(0, 7))) return null;
  const mes = MESES[Number(ant.slice(5, 7)) - 1];
  return { grupo: "ifood_relatorio", itens: [{ chave: `ifood_relatorio:${ant.slice(0, 7)}`, texto: `Envie o relatório do iFood de ${mes} (Financeiro → Relatório do iFood).` }] };
}

// ───────────── Juntando tudo ─────────────

export function calcularAlertas(d: Dados, rodada: Rodada): Alerta[] {
  if (rodada === "temperatura") return alertasTemperatura(d, false);
  const hoje = d.agora.dia;
  return [
    ...alertasTemperatura(d, d.agora.hora < 12),
    alertaLimpeza(d.limpeza, d.agora),
    ...alertasBoletos(d.contas, hoje),
    alertaCaixa(d.saldoEmpresa, d.contas, hoje),
    alertaDocumentos(d.documentos, hoje),
    alertaEstoque(d.ultimaContagem, hoje),
    alertaEstoqueBaixo(d.estoqueBaixo),
    alertaIfood(d.ifoodImportados, hoje),
  ].filter((a): a is Alerta => !!a);
}

// ───────────── Quem recebe ─────────────

export type Prefs = Partial<Record<TipoAlerta, boolean>>;

/** Tipos que o aparelho recebe: operador só cozinha; desligado nas prefs não recebe. */
export function tiposPermitidos(papel: string | null, prefs: Prefs | null): Set<TipoAlerta> {
  if (!papel) return new Set();
  const base = papel === "operador" ? TIPOS_COZINHA : TIPOS;
  return new Set(base.filter((t) => (prefs ?? {})[t] !== false));
}

/** Tira os itens já enviados hoje para este aparelho; grupos que ficarem vazios somem. */
export function filtrarNovos(alertas: Alerta[], jaEnviadas: Set<string>): Alerta[] {
  return alertas
    .map((a) => ({ ...a, itens: a.itens.filter((i) => !jaEnviadas.has(i.chave)) }))
    .filter((a) => a.itens.length);
}

export function paraAparelho(alertas: Alerta[], papel: string | null, prefs: Prefs | null, jaEnviadas: Set<string>): Alerta[] {
  const ok = tiposPermitidos(papel, prefs);
  return filtrarNovos(alertas.filter((a) => ok.has(TIPO_DO_GRUPO[a.grupo])), jaEnviadas);
}

// ───────────── Texto da notificação ─────────────

export type Notificacao = { titulo: string; corpo: string; url: string; tag: string; urgente: boolean };

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios.replace("#", String(n)));

export function montarNotificacao(a: Alerta, maxLinhas = 3): Notificacao {
  const n = a.itens.length;
  const soma = a.itens.reduce((s, i) => s + (i.valor ?? 0), 0);
  const linhas = a.itens.slice(0, maxLinhas).map((i) => i.texto);
  if (n > maxLinhas) linhas.push(`e mais ${n - maxLinhas}`);
  const corpo = linhas.join("\n");
  const base = { corpo, tag: a.grupo, urgente: false };
  switch (a.grupo) {
    case "atrasados": return { ...base, titulo: `${plural(n, "1 conta atrasada", "# contas atrasadas")} · ${reais(soma)}`, url: "#/financeiro/boletos" };
    case "venc_hoje": return { ...base, titulo: `${plural(n, "1 conta vence hoje", "# contas vencem hoje")} · ${reais(soma)}`, url: "#/financeiro/boletos" };
    case "venc_amanha": return { ...base, titulo: `${plural(n, "1 conta vence amanhã", "# contas vencem amanhã")} · ${reais(soma)}`, url: "#/financeiro/boletos" };
    case "boleto_novo": return { ...base, titulo: plural(n, "Boleto novo no CNPJ", "# boletos novos no CNPJ"), url: "#/financeiro/boletos" };
    case "caixa": return { ...base, titulo: "Atenção: caixa dos próximos 7 dias", url: "#/financeiro/fluxo" };
    case "temp_fora": return { ...base, titulo: plural(n, "Temperatura fora da faixa", "# equipamentos fora da faixa"), url: "#/sanitaria/temperatura", urgente: true };
    case "temp_atrasada": return { ...base, titulo: plural(n, "Leitura de temperatura atrasada", "# leituras de temperatura atrasadas"), url: "#/sanitaria/temperatura", urgente: true };
    case "limpeza": return { ...base, titulo: plural(n, "Limpeza pendente", "# limpezas pendentes"), url: "#/sanitaria/limpeza" };
    case "documentos": return { ...base, titulo: plural(n, "Documento vencendo", "# documentos vencendo"), url: "#/sanitaria/documentos" };
    case "estoque": return { ...base, titulo: "Contagem de estoque atrasada", url: "#/estoque/contagem" };
    case "estoque_baixo": return { ...base, titulo: plural(n, "Estoque baixo (repor)", "# insumos com estoque baixo"), url: "#/estoque", urgente: true };
    case "ifood_relatorio": return { ...base, titulo: "Relatório do iFood do mês passado", url: "#/financeiro/ifood" };
  }
}
