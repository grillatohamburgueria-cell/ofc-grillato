// Regras puras do chat de suporte (sem Deno, sem rede): usadas pela edge function
// suporte-chat e testadas com vitest em regras.test.ts.
// - Quais ferramentas cada papel pode usar.
// - Validação dos argumentos que o modelo manda para as ferramentas (nada de SQL livre).
// - Pequenos cálculos sobre as linhas lidas do banco.

export type Papel = string;

/** Ferramentas de leitura. O operador só vê dados da operação (vendas, CMV, estoque). */
export const FERRAMENTAS_OPERACAO = ["vendas", "cmv_produtos", "estoque_insumos"] as const;
export const FERRAMENTAS_FINANCEIRO = [
  "resumo_caixa",
  "contas_a_pagar",
  "extrato",
  "plano_custos_fixos",
  "simulador_base",
] as const;
export type NomeFerramenta = (typeof FERRAMENTAS_OPERACAO)[number] | (typeof FERRAMENTAS_FINANCEIRO)[number];

export function ferramentasDoPapel(papel: Papel): NomeFerramenta[] {
  if (papel === "operador") return [...FERRAMENTAS_OPERACAO];
  return [...FERRAMENTAS_OPERACAO, ...FERRAMENTAS_FINANCEIRO];
}

/** Limites de linhas por ferramenta (o modelo nunca recebe tabelas inteiras). */
export const MAX_LINHAS = 60;
export const MAX_DIAS_PERIODO = 120;

export const STATUS_CONTAS = ["aberto", "atrasado", "pago", "pendentes", "todos"] as const;
export const CANAIS = ["ifood", "anotaai", "todos"] as const;
export const GRUPOS_EXTRATO = [
  "receita_vendas", "outras_entradas", "insumos", "embalagens", "entregas", "folha", "custo_fixo",
  "marketing", "divida", "imposto", "equipamentos", "tarifa", "pessoal", "retirada_socio",
  "aporte_socio", "transferencia_interna", "conta_pessoal", "sem_grupo", "todos",
] as const;

export type Periodo = { inicio: string; fim: string };
export type ArgsValidos =
  | { nome: "resumo_caixa" }
  | { nome: "plano_custos_fixos" }
  | { nome: "simulador_base" }
  | { nome: "contas_a_pagar"; periodo: Periodo; status: (typeof STATUS_CONTAS)[number] }
  | { nome: "extrato"; periodo: Periodo; grupo: (typeof GRUPOS_EXTRATO)[number]; busca: string | null; limite: number }
  | { nome: "vendas"; periodo: Periodo; canal: (typeof CANAIS)[number] }
  | { nome: "cmv_produtos"; busca: string | null; limite: number }
  | { nome: "estoque_insumos"; somente_baixo: boolean; busca: string | null; limite: number };

export type Validacao = { ok: true; args: ArgsValidos } | { ok: false; erro: string };

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Data YYYY-MM-DD válida no calendário. */
export function dataValida(s: unknown): s is string {
  if (typeof s !== "string" || !RE_DATA.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function diasEntre(a: string, b: string): number {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export function somarDias(s: string, n: number): string {
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/**
 * Texto de busca seguro para filtros `ilike` do PostgREST: tira caracteres que mudam o
 * sentido do filtro (% _ , ( ) * \ e aspas), limita o tamanho. Vazio vira null.
 */
export function buscaSegura(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[%_,()*\\"'`;:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return t.length >= 2 ? t : null;
}

function inteiro(v: unknown, padrao: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return padrao;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function enumOu<T extends readonly string[]>(lista: T, v: unknown, padrao: T[number]): T[number] | null {
  if (v === undefined || v === null || v === "") return padrao;
  return typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T[number]) : null;
}

/** Período com padrão (últimos `diasPadrao` até hoje), ordem e tamanho máximo conferidos. */
export function validarPeriodo(
  inicio: unknown,
  fim: unknown,
  hoje: string,
  diasPadrao = 30,
  futuroPadrao = 0,
): { ok: true; periodo: Periodo } | { ok: false; erro: string } {
  const f = fim === undefined || fim === null || fim === "" ? somarDias(hoje, futuroPadrao) : fim;
  const i = inicio === undefined || inicio === null || inicio === "" ? somarDias(hoje, -diasPadrao) : inicio;
  if (!dataValida(i) || !dataValida(f)) return { ok: false, erro: "Datas devem estar no formato AAAA-MM-DD." };
  if (diasEntre(i, f) < 0) return { ok: false, erro: "A data inicial é depois da final." };
  if (diasEntre(i, f) > MAX_DIAS_PERIODO) return { ok: false, erro: `Período máximo de ${MAX_DIAS_PERIODO} dias.` };
  return { ok: true, periodo: { inicio: i, fim: f } };
}

/** Confere nome e argumentos de uma chamada de ferramenta. Nunca lança. */
export function validarChamada(nome: string, input: unknown, papel: Papel, hoje: string): Validacao {
  if (!(ferramentasDoPapel(papel) as string[]).includes(nome)) {
    return { ok: false, erro: "Ferramenta não disponível para este usuário." };
  }
  if (input !== undefined && (typeof input !== "object" || input === null || Array.isArray(input))) {
    return { ok: false, erro: "Argumentos inválidos." };
  }
  const a = (input ?? {}) as Record<string, unknown>;
  switch (nome) {
    case "resumo_caixa":
    case "plano_custos_fixos":
    case "simulador_base":
      return { ok: true, args: { nome } };
    case "contas_a_pagar": {
      // Padrão: do mês passado até 30 dias à frente (pega atrasadas e as próximas).
      const p = validarPeriodo(a.inicio, a.fim, hoje, 60, 30);
      if (!p.ok) return p;
      const status = enumOu(STATUS_CONTAS, a.status, "pendentes");
      if (!status) return { ok: false, erro: `status deve ser um de: ${STATUS_CONTAS.join(", ")}.` };
      return { ok: true, args: { nome, periodo: p.periodo, status } };
    }
    case "extrato": {
      const p = validarPeriodo(a.inicio, a.fim, hoje, 30);
      if (!p.ok) return p;
      const grupo = enumOu(GRUPOS_EXTRATO, a.grupo, "todos");
      if (!grupo) return { ok: false, erro: `grupo deve ser um de: ${GRUPOS_EXTRATO.join(", ")}.` };
      return { ok: true, args: { nome, periodo: p.periodo, grupo, busca: buscaSegura(a.busca), limite: inteiro(a.limite, 40, 1, MAX_LINHAS) } };
    }
    case "vendas": {
      const p = validarPeriodo(a.inicio, a.fim, hoje, 30);
      if (!p.ok) return p;
      const canal = enumOu(CANAIS, a.canal, "todos");
      if (!canal) return { ok: false, erro: `canal deve ser um de: ${CANAIS.join(", ")}.` };
      return { ok: true, args: { nome, periodo: p.periodo, canal } };
    }
    case "cmv_produtos":
      return { ok: true, args: { nome, busca: buscaSegura(a.busca), limite: inteiro(a.limite, 40, 1, MAX_LINHAS) } };
    case "estoque_insumos":
      return {
        ok: true,
        args: { nome, somente_baixo: a.somente_baixo === true, busca: buscaSegura(a.busca), limite: inteiro(a.limite, 40, 1, MAX_LINHAS) },
      };
    default:
      return { ok: false, erro: "Ferramenta desconhecida." };
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export type ContaBancaria = {
  nome: string;
  tipo: string | null;
  saldo_atual: number | string | null;
  saldo_atualizado_em: string | null;
  pessoal: boolean | null;
};

/**
 * Saldos por conta e o consolidado da Grillato: soma só contas da empresa com saldo
 * conhecido. Conta pessoal e fatura de cartão ficam fora (cartão aparece como dívida).
 * Conta sem saldo sincronizado não vira zero: entra em `sem_saldo`.
 */
export function resumirSaldos(contas: ContaBancaria[]) {
  let disponivel = 0;
  let algum = false;
  let faturaCartao = 0;
  const sem_saldo: string[] = [];
  const contasOut = contas.map((c) => {
    const s = num(c.saldo_atual);
    const cartao = c.tipo === "cartao_credito";
    if (s === null) sem_saldo.push(c.nome);
    else if (cartao && !c.pessoal) faturaCartao += Math.abs(s);
    else if (!c.pessoal) { disponivel += s; algum = true; }
    return {
      conta: c.nome,
      tipo: cartao ? "cartão de crédito (fatura)" : c.tipo ?? "conta",
      pessoal: !!c.pessoal,
      saldo: s === null ? null : cartao ? -Math.abs(s) : r2(s),
      atualizado_em: c.saldo_atualizado_em?.slice(0, 16) ?? null,
      entra_no_consolidado: s !== null && !cartao && !c.pessoal,
    };
  });
  return {
    contas: contasOut,
    saldo_consolidado_empresa: algum ? r2(disponivel) : null,
    fatura_cartao_empresa: r2(faturaCartao),
    contas_sem_saldo: sem_saldo,
    observacao: "Consolidado = soma das contas da empresa com saldo sincronizado. Contas pessoais e fatura do cartão não entram.",
  };
}

export type PedidoLinha = {
  data_pedido: string;
  canal: string | null;
  subtotal: number | string | null;
  taxa_entrega: number | string | null;
  taxa_plataforma: number | string | null;
  desconto: number | string | null;
  total: number | string | null;
};

/** Agrega pedidos por canal e por dia (faturamento de vendas, não é dinheiro no banco). */
export function agregarVendas(pedidos: PedidoLinha[]) {
  type Soma = { pedidos: number; total: number; subtotal: number; desconto: number; taxa_plataforma: number; taxa_entrega: number };
  const nova = (): Soma => ({ pedidos: 0, total: 0, subtotal: 0, desconto: 0, taxa_plataforma: 0, taxa_entrega: 0 });
  const porCanal: Record<string, Soma> = {};
  const porDia: Record<string, Soma> = {};
  const geral = nova();
  for (const p of pedidos) {
    const canal = p.canal ?? "sem_canal";
    const dia = String(p.data_pedido).slice(0, 10);
    for (const s of [geral, (porCanal[canal] ??= nova()), (porDia[dia] ??= nova())]) {
      s.pedidos += 1;
      s.total += num(p.total) ?? 0;
      s.subtotal += num(p.subtotal) ?? 0;
      s.desconto += num(p.desconto) ?? 0;
      s.taxa_plataforma += num(p.taxa_plataforma) ?? 0;
      s.taxa_entrega += num(p.taxa_entrega) ?? 0;
    }
  }
  const fechar = (s: Soma) => ({
    pedidos: s.pedidos,
    total: r2(s.total),
    subtotal: r2(s.subtotal),
    desconto: r2(s.desconto),
    taxa_plataforma: r2(s.taxa_plataforma),
    taxa_entrega: r2(s.taxa_entrega),
    ticket_medio: s.pedidos ? r2(s.total / s.pedidos) : null,
  });
  const dias = Object.keys(porDia).sort();
  return {
    geral: fechar(geral),
    por_canal: Object.fromEntries(Object.entries(porCanal).map(([k, v]) => [k, fechar(v)])),
    // Só os últimos dias, para não estourar o contexto.
    por_dia: dias.slice(-MAX_LINHAS).map((d) => ({ dia: d, ...fechar(porDia[d]) })),
    observacao: "Faturamento de vendas (pedidos concluídos). Não é dinheiro disponível: iFood repassa depois, com taxas.",
  };
}

/** Corta texto longo (resultado de ferramenta) mantendo JSON legível para o modelo. */
export function limitarTexto(s: string, max = 12_000): string {
  return s.length <= max ? s : s.slice(0, max) + `\n…[cortado: ${s.length - max} caracteres a mais]`;
}

/** Mensagem do usuário: texto, sem caracteres de controle, 1 a 2000 caracteres. */
export function limparMensagem(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // deno-lint-ignore no-control-regex
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!t || t.length > 2000) return null;
  return t;
}

export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Dia no horário de Brasília (UTC-3, sem horário de verão desde 2019) de um timestamp. */
export function diaLocal(ts: string): string {
  const t = Date.parse(ts);
  if (!Number.isFinite(t)) return String(ts).slice(0, 10);
  return new Date(t - 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Hoje (AAAA-MM-DD) no horário de Brasília. */
export function hojeLocal(agora = Date.now()): string {
  return new Date(agora - 3 * 3_600_000).toISOString().slice(0, 10);
}

export type MensagemSalva = { papel: string; conteudo: string };

/**
 * Histórico para o modelo: só texto, começa com pergunta do usuário, no máximo `max`
 * mensagens (as mais recentes) e cada uma cortada em 4000 caracteres.
 */
export function montarHistorico(msgs: MensagemSalva[], max = 16): { role: "user" | "assistant"; content: string }[] {
  const ok = msgs
    .filter((m) => (m.papel === "user" || m.papel === "assistant") && typeof m.conteudo === "string" && m.conteudo.trim())
    .slice(-max)
    .map((m) => ({ role: m.papel as "user" | "assistant", content: m.conteudo.slice(0, 4000) }));
  while (ok.length && ok[0].role !== "user") ok.shift();
  return ok;
}

// ---------------------------------------------------------------------------
// Ferramentas descritas uma vez só, em JSON Schema simples; cada provedor de IA
// (provedores/anthropic.ts, provedores/gemini.ts) converte para o formato dele.

export type EsquemaJson = {
  type: "object" | "string" | "integer" | "number" | "boolean" | "array";
  description?: string;
  enum?: readonly string[];
  properties?: Record<string, EsquemaJson>;
  required?: readonly string[];
  items?: EsquemaJson;
  additionalProperties?: boolean;
};
export type DefinicaoFerramenta = { descricao: string; parametros: EsquemaJson };

const objeto = (properties: Record<string, EsquemaJson>): EsquemaJson => ({ type: "object", properties, additionalProperties: false });
const PERIODO: Record<string, EsquemaJson> = {
  inicio: { type: "string", description: "Data inicial AAAA-MM-DD (opcional)." },
  fim: { type: "string", description: "Data final AAAA-MM-DD (opcional)." },
};

export const DEFINICOES: Record<NomeFerramenta, DefinicaoFerramenta> = {
  resumo_caixa: {
    descricao: "Saldo de cada conta bancária sincronizada e o saldo consolidado da empresa (sem contas pessoais e sem a fatura do cartão). Use para 'quanto tenho', 'quanto posso gastar', 'por que o caixa está negativo'.",
    parametros: objeto({}),
  },
  contas_a_pagar: {
    descricao: "Boletos e contas a pagar por vencimento, com totais por situação. Padrão: pendentes (em aberto + atrasadas) de 60 dias atrás até 30 dias à frente.",
    parametros: objeto({ ...PERIODO, status: { type: "string", enum: STATUS_CONTAS } }),
  },
  extrato: {
    descricao: "Movimentações do extrato bancário (entradas positivas, saídas negativas) com total por grupo. Padrão: últimos 30 dias. 'sem_grupo' = ainda não classificadas.",
    parametros: objeto({
      ...PERIODO,
      grupo: { type: "string", description: "Filtra por grupo (ex.: insumos, folha, divida, receita_vendas, sem_grupo, todos)." },
      busca: { type: "string", description: "Trecho da descrição (ex.: nome do fornecedor)." },
      limite: { type: "integer", description: `Quantas movimentações listar (1 a ${MAX_LINHAS}).` },
    }),
  },
  vendas: {
    descricao: "Vendas (pedidos concluídos) por canal e por dia: quantidade, total, descontos, taxas e ticket médio. É faturamento, não dinheiro na conta. Padrão: últimos 30 dias.",
    parametros: objeto({ ...PERIODO, canal: { type: "string", enum: CANAIS } }),
  },
  cmv_produtos: {
    descricao: "CMV (custo dos ingredientes pela ficha técnica) e margem de cada produto do cardápio, incluindo margem de contribuição no iFood e no canal direto.",
    parametros: objeto({ busca: { type: "string", description: "Trecho do nome do produto." }, limite: { type: "integer" } }),
  },
  estoque_insumos: {
    descricao: "Insumos com estoque atual, estoque mínimo e custo unitário. somente_baixo=true lista só os que estão abaixo do mínimo.",
    parametros: objeto({ somente_baixo: { type: "boolean" }, busca: { type: "string" }, limite: { type: "integer" } }),
  },
  plano_custos_fixos: {
    descricao: "Plano de custos fixos mensais (aluguel, salários, sistemas...): valor, dia de vencimento, prioridade e total do mês.",
    parametros: objeto({}),
  },
  simulador_base: {
    descricao: "Base do simulador de lucro: vendas, descontos e CMV por canal na janela recente, movimentações de 90 dias por grupo e premissas (taxas, metas).",
    parametros: objeto({}),
  },
};

/** Nome amigável mostrado na tela enquanto a IA consulta ("Consultando vendas…"). */
export const ROTULO: Record<NomeFerramenta, string> = {
  resumo_caixa: "saldos das contas",
  contas_a_pagar: "contas a pagar",
  extrato: "extrato bancário",
  vendas: "vendas",
  cmv_produtos: "CMV dos produtos",
  estoque_insumos: "estoque",
  plano_custos_fixos: "custos fixos",
  simulador_base: "base do simulador",
};

// ---------------------------------------------------------------------------
// Provedor de IA e o contrato comum entre index.ts e os provedores.

export const MAX_VOLTAS = 6; // chamadas ao modelo por mensagem
export const ORCAMENTO_TOKENS = 150_000; // entrada + saída somadas por mensagem; passou disso, responde sem mais consultas
export const MAX_TOKENS_RESPOSTA = 8000; // por chamada ao modelo (inclui o raciocínio)

export type Provedor = "gemini" | "anthropic";

/**
 * Qual IA usar. SUPORTE_PROVEDOR manda, se a chave dele existir; senão Gemini (gratuito)
 * quando houver GEMINI_API_KEY, senão Anthropic. null = nenhum configurado (503).
 */
export function escolherProvedor(cfg: { provedor?: string | null; temGemini: boolean; temAnthropic: boolean }): Provedor | null {
  const p = (cfg.provedor ?? "").trim().toLowerCase();
  if (p === "gemini") return cfg.temGemini ? "gemini" : null;
  if (p === "anthropic") return cfg.temAnthropic ? "anthropic" : null;
  if (cfg.temGemini) return "gemini";
  if (cfg.temAnthropic) return "anthropic";
  return null;
}

export type ResultadoFerramenta = { ok: boolean; conteudo: string };

/** O que index.ts entrega a um provedor para responder uma mensagem. */
export type ContextoChat = {
  sistema: string;
  historico: { role: "user" | "assistant"; content: string }[];
  /** Linha "[Contexto do sistema: hoje é ...]" enviada junto com a pergunta. */
  contexto: string;
  mensagem: string;
  ferramentas: NomeFerramenta[];
  /** Valida e executa a ferramenta (e avisa a tela). Nunca lança. */
  rodarFerramenta: (nome: string, args: unknown) => Promise<ResultadoFerramenta>;
  /** Manda um pedaço de texto para a tela; `volta` separa o texto de voltas diferentes. */
  texto: (t: string, volta: number) => void;
  signal: AbortSignal;
};

/** erro: mensagem amigável para a tela (null = deu certo). modelo: gravado em suporte_mensagens. */
export type ResultadoChat = { erro: string | null; tokensEntrada: number; tokensSaida: number; modelo: string };

export const AVISO_RECUSA = "Não consigo ajudar com esse pedido. Posso responder dúvidas sobre o GRILLATO OS e os números da Grillato.";
export const AVISO_CORTADA = "(Resposta cortada por tamanho. Peça um resumo menor.)";
