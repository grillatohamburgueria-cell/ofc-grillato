// extrair-recibo: lê a foto de um recibo/cupom com IA (Gemini; fallback Anthropic) e devolve JSON.
// Segurança: exige login autorizado e não operador; limite de 30 leituras/hora por usuário;
// imagem de no máximo ~10 MB; erros da IA não são repassados ao navegador.
// Segredos: GEMINI_API_KEY (ou VISION_API_KEY). Opcionais: GEMINI_MODEL, VISION_MODEL.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta } from "../_shared/seguranca.ts";

const PROMPT = `Voce e um especialista em ler recibos, cupons fiscais e notas de venda brasileiros (inclusive termicos, tortos ou manuscritos).
Extraia os dados da imagem e responda APENAS com um objeto JSON valido, sem markdown e sem comentarios.
Esquema exato:
{"fornecedor": string|null, "data": "YYYY-MM-DD"|null, "numero": string|null, "total": number|null, "confianca": number, "itens": [{"descricao": string, "quantidade": number, "valor_unitario": number, "valor_total": number}]}
Regras: use ponto como separador decimal; quantidade padrao 1 quando nao houver; valor_total = quantidade * valor_unitario quando possivel; confianca entre 0 e 1; ignore linhas de subtotal, total, troco, formas de pagamento e CNPJ/CPF na lista de itens. Responda somente o JSON.`;

const MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const MAX_BASE64 = 14_000_000; // ~10 MB

function extractJSON(text: string) {
  if (!text) return null;
  const t = text.trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch (_) { /* tenta o trecho entre chaves */ }
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (_) { /* sem JSON */ } }
  return null;
}

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req, { bloquearOperador: true });
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`ia_recibo:${s.user.id}`, 30, 3600))) {
      return resposta(req, falha("Limite de leituras por hora atingido. Tente mais tarde."), 429);
    }

    const body = await lerJson(req, MAX_BASE64 + 2000);
    if (body instanceof Response) return body;
    const image_base64 = typeof body.image_base64 === "string" ? body.image_base64 : "";
    const mime = typeof body.mime === "string" && MIMES.has(body.mime) ? body.mime : "image/jpeg";
    if (!image_base64) return resposta(req, falha("Imagem ausente."), 400);
    if (!/^[A-Za-z0-9+/=\s]+$/.test(image_base64.slice(0, 2000))) return resposta(req, falha("Imagem inválida."), 400);

    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    const anthropicKey = Deno.env.get("VISION_API_KEY");
    if (!geminiKey && !anthropicKey) return resposta(req, falha("Leitura por IA não configurada no servidor."), 503);

    let text = "";
    let usedModel = "";
    if (geminiKey) {
      const envModel = Deno.env.get("GEMINI_MODEL");
      const models = envModel ? [envModel] : ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];
      for (const model of models) {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ inline_data: { mime_type: mime, data: image_base64 } }, { text: PROMPT }] }],
            generationConfig: { response_mime_type: "application/json", temperature: 0 },
          }),
        });
        if (resp.ok) {
          const out = await resp.json();
          text = (out?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("\n");
          usedModel = model;
          break;
        }
        console.error(`Gemini (${model}) ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
        if (resp.status !== 429 && resp.status !== 404) break;
      }
    } else {
      const model = Deno.env.get("VISION_MODEL") || "claude-3-5-sonnet-20241022";
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": anthropicKey!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: 1800, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: mime, data: image_base64 } }, { type: "text", text: PROMPT }] }] }),
      });
      if (resp.ok) {
        const out = await resp.json();
        text = (out.content || []).map((c: { text?: string }) => c.text || "").join("\n");
        usedModel = model;
      } else {
        console.error(`Anthropic ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
      }
    }
    if (!text) return resposta(req, falha("A IA não conseguiu ler a imagem agora. Tente de novo."), 502);

    const parsed = extractJSON(text);
    if (!parsed || typeof parsed !== "object") return resposta(req, falha("Não consegui interpretar o retorno da IA."), 502);
    (parsed as Record<string, unknown>)._modelo = usedModel;
    return resposta(req, parsed, 200);
  } catch (e) {
    return erroInterno(req, e);
  }
});
