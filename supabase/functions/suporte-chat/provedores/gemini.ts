// Provedor Google Gemini (API REST, camada gratuita) para o chat de suporte.
// - Chave: GEMINI_API_KEY, enviada SÓ no cabeçalho x-goog-api-key (nunca na URL, nunca no log).
// - Modelo: SUPORTE_MODELO_GEMINI; sem ele tenta, nesta ordem, os modelos de MODELOS_PADRAO
//   (passa para o próximo se o modelo não existir ou a cota gratuita dele acabou).
// - Chamada de função: o Gemini pede ferramentas (functionCall), a função executa as
//   consultas fixas e devolve functionResponse. A resposta do modelo volta inteira para ele
//   (inclusive thoughtSignature, exigida pelos modelos com raciocínio).
import {
  DEFINICOES,
  type ContextoChat,
  MAX_TOKENS_RESPOSTA,
  MAX_VOLTAS,
  ORCAMENTO_TOKENS,
  type ResultadoChat,
} from "../regras.ts";
import {
  avisoParada,
  chamadasDe,
  type ConteudoGemini,
  contentsGemini,
  declaracoesGemini,
  juntarPartes,
  lerPedaco,
  lerSSEGemini,
  mensagemErroGemini,
  type ParteGemini,
  respostaFuncao,
  tentarOutroModelo,
  textoVisivel,
} from "../gemini_formato.ts";

/** Modelos "flash" (rápidos, com camada gratuita). Os "-latest" acompanham a versão estável mais nova. */
export const MODELOS_PADRAO = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest"];

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

class ErroGemini extends Error {
  constructor(readonly status: number, readonly corpo: string) { super(`gemini ${status}`); }
}

export async function responderGemini(ctx: ContextoChat, chave: string, modeloEnv?: string | null): Promise<ResultadoChat> {
  const modelos = modeloEnv ? [modeloEnv] : MODELOS_PADRAO;
  let modelo = modelos[0];
  let tokEntrada = 0, tokSaida = 0;
  const contents: ConteudoGemini[] = contentsGemini(ctx.historico, ctx.contexto, ctx.mensagem);
  const tools = [{ functionDeclarations: declaracoesGemini(ctx.ferramentas, DEFINICOES) }];
  const resultado = (erro: string | null): ResultadoChat => ({ erro, tokensEntrada: tokEntrada, tokensSaida: tokSaida, modelo: `gemini:${modelo}` });

  try {
    for (let volta = 0; volta < MAX_VOLTAS; volta++) {
      const ultima = volta === MAX_VOLTAS - 1 || tokEntrada + tokSaida > ORCAMENTO_TOKENS;
      const corpo = JSON.stringify({
        systemInstruction: { parts: [{ text: ctx.sistema }] },
        contents,
        tools,
        toolConfig: { functionCallingConfig: { mode: ultima ? "NONE" : "AUTO" } },
        generationConfig: { maxOutputTokens: MAX_TOKENS_RESPOSTA },
      });

      // Abre o fluxo. Só troca de modelo na primeira volta (depois a conversa já tem
      // partes daquele modelo, que outro modelo não aceitaria).
      let resp: Response | null = null;
      const opcoes = volta === 0 ? modelos : [modelo];
      for (const m of opcoes) {
        const r = await fetch(`${BASE}/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": chave },
          body: corpo,
          signal: ctx.signal,
        });
        modelo = m;
        if (r.ok && r.body) { resp = r; break; }
        const erroCorpo = (await r.text()).slice(0, 600);
        console.error(`gemini (${m}) ${r.status}: ${erroCorpo.slice(0, 300)}`);
        if (!tentarOutroModelo(r.status) || m === opcoes[opcoes.length - 1]) throw new ErroGemini(r.status, erroCorpo);
      }
      if (!resp?.body) throw new ErroGemini(502, "sem corpo");

      // Lê o fluxo: texto vai para a tela na hora; partes são guardadas para devolver ao modelo.
      const partes: ParteGemini[] = [];
      let finish: string | null = null, bloqueio: string | null = null;
      let entrada = 0, saida = 0;
      const leitor = resp.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await leitor.read();
        if (value) buffer += value;
        const { dados, resto } = lerSSEGemini(done ? buffer + "\n\n" : buffer);
        buffer = resto;
        for (const d of dados) {
          const p = lerPedaco(d);
          if (p.erro) throw new ErroGemini(p.erro.code, p.erro.corpo.slice(0, 600));
          const t = textoVisivel(p.partes);
          if (t) ctx.texto(t, volta);
          juntarPartes(partes, p.partes);
          if (p.finishReason) finish = p.finishReason;
          if (p.bloqueio) bloqueio = p.bloqueio;
          if (p.tokensEntrada !== null) entrada = p.tokensEntrada;
          if (p.tokensSaida !== null) saida = p.tokensSaida;
        }
        if (done) break;
      }
      tokEntrada += entrada;
      tokSaida += saida;

      const chamadas = chamadasDe(partes);
      if (!chamadas.length || ultima) {
        const aviso = avisoParada(finish, bloqueio);
        if (aviso) ctx.texto(`\n\n${aviso}`, volta);
        return resultado(null);
      }

      contents.push({ role: "model", parts: partes });
      const respostas = await Promise.all(chamadas.map(async (c) => {
        const r = await ctx.rodarFerramenta(c.name, c.args);
        return respostaFuncao(c, r.ok, r.conteudo);
      }));
      contents.push({ role: "user", parts: respostas });
    }
    return resultado(null);
  } catch (e) {
    if (ctx.signal.aborted) return resultado(null);
    if (e instanceof ErroGemini) return resultado(mensagemErroGemini(e.status, e.corpo));
    console.error("suporte-chat gemini:", e instanceof Error ? e.stack ?? e.message : String(e));
    return resultado("Erro ao responder. Tente de novo.");
  }
}
