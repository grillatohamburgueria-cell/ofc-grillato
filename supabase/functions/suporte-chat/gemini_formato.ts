// Conversões puras para a API REST do Google Gemini (sem Deno, sem rede), usadas por
// provedores/gemini.ts e testadas com vitest em gemini_formato.test.ts.
// - Ferramentas (JSON Schema) → functionDeclarations (subconjunto OpenAPI do Gemini).
// - Histórico salvo → contents (papéis "user" / "model").
// - Leitura do fluxo SSE de streamGenerateContent e montagem das partes da resposta.
// - Motivos de parada e erros HTTP → mensagens simples em português.
import {
  AVISO_CORTADA,
  AVISO_RECUSA,
  type DefinicaoFerramenta,
  type EsquemaJson,
  type NomeFerramenta,
} from "./regras.ts";

export type EsquemaGemini = {
  type: "OBJECT" | "STRING" | "INTEGER" | "NUMBER" | "BOOLEAN" | "ARRAY";
  description?: string;
  enum?: string[];
  properties?: Record<string, EsquemaGemini>;
  required?: string[];
  items?: EsquemaGemini;
};

export type DeclaracaoGemini = { name: string; description: string; parameters?: EsquemaGemini };

export type ParteGemini = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; id?: string; response: Record<string, unknown> };
  [outro: string]: unknown;
};
export type ConteudoGemini = { role: "user" | "model"; parts: ParteGemini[] };

/**
 * JSON Schema → Schema do Gemini: tipos em maiúsculas, sem additionalProperties
 * (o Gemini recusa campos fora do subconjunto OpenAPI). Só copia o que ele entende.
 */
export function paraEsquemaGemini(e: EsquemaJson): EsquemaGemini {
  const out: EsquemaGemini = { type: e.type.toUpperCase() as EsquemaGemini["type"] };
  if (e.description) out.description = e.description;
  if (e.enum?.length) out.enum = [...e.enum];
  if (e.type === "object" && e.properties) {
    out.properties = Object.fromEntries(Object.entries(e.properties).map(([k, v]) => [k, paraEsquemaGemini(v)]));
    if (e.required?.length) out.required = [...e.required];
  }
  if (e.type === "array" && e.items) out.items = paraEsquemaGemini(e.items);
  return out;
}

/** Declarações de função para o Gemini. Ferramenta sem argumentos vai sem `parameters` (objeto vazio dá erro). */
export function declaracoesGemini(nomes: NomeFerramenta[], defs: Record<NomeFerramenta, DefinicaoFerramenta>): DeclaracaoGemini[] {
  return nomes.map((nome) => {
    const d = defs[nome];
    const temArgs = d.parametros.type === "object" && Object.keys(d.parametros.properties ?? {}).length > 0;
    return temArgs
      ? { name: nome, description: d.descricao, parameters: paraEsquemaGemini(d.parametros) }
      : { name: nome, description: d.descricao };
  });
}

/**
 * Histórico (já filtrado por montarHistorico) + pergunta atual → contents do Gemini.
 * "assistant" vira "model"; mensagens seguidas do mesmo papel são juntadas (o Gemini
 * espera alternância). A pergunta atual vai com a linha de contexto antes.
 */
export function contentsGemini(
  historico: { role: "user" | "assistant"; content: string }[],
  contexto: string,
  mensagem: string,
): ConteudoGemini[] {
  const out: ConteudoGemini[] = [];
  const add = (role: "user" | "model", parts: ParteGemini[]) => {
    const ult = out[out.length - 1];
    if (ult && ult.role === role) ult.parts.push(...parts);
    else out.push({ role, parts });
  };
  for (const m of historico) add(m.role === "assistant" ? "model" : "user", [{ text: m.content }]);
  add("user", [{ text: contexto }, { text: mensagem }]);
  return out;
}

/** Lê eventos "data: {...}" do fluxo SSE do Gemini. Devolve os JSON completos e o resto incompleto. */
export function lerSSEGemini(buffer: string): { dados: unknown[]; resto: string } {
  const normal = buffer.replace(/\r\n/g, "\n");
  const blocos = normal.split("\n\n");
  const resto = blocos.pop() ?? "";
  const dados: unknown[] = [];
  for (const bloco of blocos) {
    const linhas = bloco.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart());
    if (!linhas.length) continue;
    try { dados.push(JSON.parse(linhas.join("\n"))); } catch { /* pedaço malformado: ignora */ }
  }
  return { dados, resto };
}

/**
 * Junta as partes que chegam em pedaços no fluxo, na ordem. Texto comum seguido de texto
 * comum vira uma parte só; partes com assinatura de raciocínio (thoughtSignature),
 * pensamento ou chamada de função ficam como vieram (o Gemini exige recebê-las de volta).
 */
export function juntarPartes(acc: ParteGemini[], novas: ParteGemini[]): ParteGemini[] {
  for (const p of novas) {
    const ult = acc[acc.length - 1];
    const simples = (x: ParteGemini) => typeof x.text === "string" && Object.keys(x).length === 1;
    if (ult && simples(ult) && simples(p)) ult.text = (ult.text ?? "") + p.text;
    else acc.push({ ...p });
  }
  return acc;
}

/** Texto visível de um pedaço (sem os "pensamentos" do modelo). */
export function textoVisivel(partes: ParteGemini[]): string {
  return partes.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("");
}

export type ChamadaGemini = { name: string; args: Record<string, unknown>; id?: string };

export function chamadasDe(partes: ParteGemini[]): ChamadaGemini[] {
  return partes
    .filter((p) => p.functionCall && typeof p.functionCall.name === "string")
    .map((p) => {
      const fc = p.functionCall!;
      const args = fc.args && typeof fc.args === "object" && !Array.isArray(fc.args) ? fc.args : {};
      return fc.id ? { name: fc.name, args, id: fc.id } : { name: fc.name, args };
    });
}

/** Resposta de função para devolver ao Gemini (o campo `response` tem de ser objeto). */
export function respostaFuncao(c: ChamadaGemini, ok: boolean, conteudo: string): ParteGemini {
  return {
    functionResponse: {
      name: c.name,
      ...(c.id ? { id: c.id } : {}),
      response: ok ? { resultado: conteudo } : { erro: conteudo },
    },
  };
}

/** Pedaço da resposta do Gemini já interpretado. */
export type PedacoGemini = {
  partes: ParteGemini[];
  finishReason: string | null;
  bloqueio: string | null;
  tokensEntrada: number | null;
  tokensSaida: number | null;
  erro: { code: number; corpo: string } | null;
};

export function lerPedaco(d: unknown): PedacoGemini {
  // deno-lint-ignore no-explicit-any
  const o = (d && typeof d === "object" ? d : {}) as Record<string, any>;
  if (o.error && typeof o.error === "object") {
    return { partes: [], finishReason: null, bloqueio: null, tokensEntrada: null, tokensSaida: null, erro: { code: Number(o.error.code) || 500, corpo: JSON.stringify(o.error) } };
  }
  const cand = Array.isArray(o.candidates) ? o.candidates[0] : undefined;
  const partes = Array.isArray(cand?.content?.parts) ? (cand.content.parts as ParteGemini[]) : [];
  const u = o.usageMetadata;
  return {
    partes,
    finishReason: typeof cand?.finishReason === "string" ? cand.finishReason : null,
    bloqueio: typeof o.promptFeedback?.blockReason === "string" ? o.promptFeedback.blockReason : null,
    tokensEntrada: u ? (Number(u.promptTokenCount) || 0) + (Number(u.toolUsePromptTokenCount) || 0) : null,
    tokensSaida: u ? (Number(u.candidatesTokenCount) || 0) + (Number(u.thoughtsTokenCount) || 0) : null,
    erro: null,
  };
}

const BLOQUEIOS = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "LANGUAGE", "IMAGE_SAFETY"]);
const FALHA_FERRAMENTA = new Set(["MALFORMED_FUNCTION_CALL", "UNEXPECTED_TOOL_CALL", "TOO_MANY_TOOL_CALLS", "MISSING_THOUGHT_SIGNATURE"]);

/**
 * Aviso para a tela quando o modelo parou sem chamar ferramentas por um motivo diferente
 * de STOP (ou a pergunta foi bloqueada). null = terminou normalmente.
 */
export function avisoParada(finishReason: string | null, bloqueio: string | null): string | null {
  if (bloqueio) return AVISO_RECUSA;
  if (!finishReason || finishReason === "STOP" || finishReason === "FINISH_REASON_UNSPECIFIED") return null;
  if (finishReason === "MAX_TOKENS") return AVISO_CORTADA;
  if (FALHA_FERRAMENTA.has(finishReason)) return "Não consegui consultar os dados agora. Tente perguntar de outro jeito.";
  if (BLOQUEIOS.has(finishReason)) return AVISO_RECUSA;
  return "A resposta parou no meio. Tente de novo.";
}

export const MSG_LIMITE_DIA = "O suporte gratuito atingiu o limite de hoje. Tente mais tarde.";
export const MSG_LIMITE_MINUTO = "O suporte gratuito recebeu muitas perguntas seguidas. Espere um minuto e tente de novo.";
export const MSG_CHAVE = "Chat ainda não configurado corretamente (chave da IA recusada).";

/**
 * Erro HTTP do Gemini → mensagem para a tela. O corpo vem da API (nunca contém a chave,
 * que vai só no cabeçalho x-goog-api-key).
 */
export function mensagemErroGemini(status: number, corpo: string): string {
  if (status === 429) return /PerMinute/i.test(corpo) && !/PerDay/i.test(corpo) ? MSG_LIMITE_MINUTO : MSG_LIMITE_DIA;
  if (status === 401 || status === 403) return MSG_CHAVE;
  if (status === 400 && /API_KEY|API key/i.test(corpo)) return MSG_CHAVE;
  if (status === 404) return "Modelo de IA não encontrado. Peça ao administrador para revisar a configuração do chat.";
  if (status === 503 || status === 500 || status === 504) return "A IA está sobrecarregada agora. Tente de novo em um minuto.";
  return "A IA não respondeu agora. Tente de novo.";
}

/** Vale tentar o próximo modelo da lista? (modelo inexistente ou cota daquele modelo esgotada) */
export const tentarOutroModelo = (status: number) => status === 404 || status === 429 || status === 500 || status === 503 || status === 504;
