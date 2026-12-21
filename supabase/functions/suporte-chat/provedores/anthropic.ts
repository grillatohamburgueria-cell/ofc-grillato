// Provedor Anthropic (Claude, pago) para o chat de suporte. Opcional: usado quando
// SUPORTE_PROVEDOR=anthropic ou quando só existe ANTHROPIC_API_KEY.
// - SUPORTE_MODELO (padrão claude-sonnet-5-5; claude-opus-5-5 responde melhor e custa mais).
// - SUPORTE_ESFORCO (low | medium | high; padrão medium).
// - SUPORTE_FALLBACK ("on" liga o modelo reserva em caso de recusa; desligado por padrão).
import Anthropic from "npm:@anthropic-ai/sdk@1.23.0";
import {
  AVISO_CORTADA,
  AVISO_RECUSA,
  type ContextoChat,
  DEFINICOES,
  MAX_TOKENS_RESPOSTA,
  MAX_VOLTAS,
  ORCAMENTO_TOKENS,
  type ResultadoChat,
} from "../regras.ts";

const MODELO = Deno.env.get("SUPORTE_MODELO") || "claude-sonnet-5-5";
const ESFORCO = (["low", "medium", "high"] as const).find((e) => e === Deno.env.get("SUPORTE_ESFORCO")) ?? "medium";
const USAR_FALLBACK = Deno.env.get("SUPORTE_FALLBACK") === "on";

export async function responderAnthropic(ctx: ContextoChat, apiKey: string): Promise<ResultadoChat> {
  let tokEntrada = 0, tokSaida = 0;
  const resultado = (erro: string | null): ResultadoChat => ({ erro, tokensEntrada: tokEntrada, tokensSaida: tokSaida, modelo: MODELO });
  const tools: Anthropic.Beta.BetaTool[] = ctx.ferramentas.map((nome) => ({
    name: nome,
    description: DEFINICOES[nome].descricao,
    input_schema: DEFINICOES[nome].parametros as unknown as Anthropic.Beta.BetaTool["input_schema"],
    eager_input_streaming: true,
  }));
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...ctx.historico,
    { role: "user", content: [{ type: "text", text: ctx.contexto }, { type: "text", text: ctx.mensagem }] },
  ];
  const client = new Anthropic({ apiKey, maxRetries: 2 });

  try {
    for (let volta = 0; volta < MAX_VOLTAS; volta++) {
      const ultima = volta === MAX_VOLTAS - 1 || tokEntrada + tokSaida > ORCAMENTO_TOKENS;
      const stream = client.beta.messages.stream({
        model: MODELO,
        max_tokens: MAX_TOKENS_RESPOSTA,
        system: [{ type: "text", text: ctx.sistema, cache_control: { type: "ephemeral" } }],
        tools,
        tool_choice: ultima ? { type: "none" } : { type: "auto" },
        thinking: { type: "adaptive" },
        output_config: { effort: ESFORCO },
        cache_control: { type: "ephemeral" },
        messages,
        ...(USAR_FALLBACK ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      }, { signal: ctx.signal });
      stream.on("text", (d) => ctx.texto(d, volta));
      const msg = await stream.finalMessage();
      tokEntrada += (msg.usage.input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0);
      tokSaida += msg.usage.output_tokens ?? 0;

      if (msg.stop_reason === "refusal") { ctx.texto(`\n\n${AVISO_RECUSA}`, volta); break; }
      if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content }); continue; }
      const chamadas = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (!chamadas.length) {
        if (msg.stop_reason === "max_tokens") ctx.texto(`\n\n${AVISO_CORTADA}`, volta);
        break;
      }
      if (msg.stop_reason === "max_tokens") return resultado("A resposta ficou grande demais. Tente uma pergunta mais específica.");

      messages.push({ role: "assistant", content: msg.content });
      const resultados = await Promise.all(chamadas.map(async (c): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
        const r = await ctx.rodarFerramenta(c.name, c.input);
        return r.ok
          ? { type: "tool_result", tool_use_id: c.id, content: r.conteudo }
          : { type: "tool_result", tool_use_id: c.id, is_error: true, content: r.conteudo };
      }));
      messages.push({ role: "user", content: resultados });
    }
    return resultado(null);
  } catch (e) {
    if (ctx.signal.aborted) return resultado(null);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      console.error("anthropic auth:", e.status);
      return resultado("Chat ainda não configurado corretamente (chave da IA recusada).");
    }
    if (e instanceof Anthropic.RateLimitError) return resultado("A IA está ocupada agora. Tente de novo em um minuto.");
    if (e instanceof Anthropic.APIError) { console.error("anthropic:", e.status, e.message); return resultado("A IA não respondeu agora. Tente de novo."); }
    console.error("suporte-chat anthropic:", e instanceof Error ? e.stack ?? e.message : String(e));
    return resultado("Erro ao responder. Tente de novo.");
  }
}
