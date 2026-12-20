// ler-boleto: lê a foto (ou PDF escaneado) de um boleto com o Gemini e devolve os dados em JSON.
// Segredo necessário no Supabase: GEMINI_API_KEY (opcional: GEMINI_MODEL).
// Exige usuário logado e autorizado (seguranca.usuarios_autorizados), bloqueia operador,
// limita a 30 leituras/hora por usuário e não repassa erros internos da IA ao navegador.
// O app confere a linha digitável devolvida (dígitos verificadores) antes de usar.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta } from "../_shared/seguranca.ts";

const PROMPT = `Voce le boletos bancarios e contas de consumo brasileiros (luz, agua, telefone, tributos), inclusive fotos tortas ou com reflexo.
Responda APENAS com um objeto JSON valido, sem markdown e sem comentarios, exatamente neste esquema:
{"linha_digitavel": string|null, "valor": number|null, "vencimento": "YYYY-MM-DD"|null, "beneficiario": string|null, "cnpj_beneficiario": string|null}
Regras:
- linha_digitavel: a sequencia numerica impressa acima do codigo de barras (47 digitos em boleto bancario; 48 digitos em conta de consumo, comecando com 8). Devolva SOMENTE os digitos, sem pontos nem espacos. Se nao conseguir ler TODOS os digitos com certeza, devolva null. Nunca invente digitos.
- valor: "valor do documento" ou "total a pagar", com ponto decimal. null se nao estiver legivel.
- vencimento: data de vencimento no formato YYYY-MM-DD. null se nao houver.
- beneficiario: nome do beneficiario/cedente/empresa que vai receber. cnpj_beneficiario: CNPJ dele, se aparecer.
Responda somente o JSON.`;

const MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);
const MAX_BASE64 = 14_000_000; // ~10 MB

function extractJSON(text: string) {
  if (!text) return null;
  const t = text.trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch (_) { /* tenta o trecho entre chaves */ }
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (_) { /* sem JSON */ } }
  return null;
}
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : null);
function normalizar(p: Record<string, unknown>) {
  const digitos = typeof p.linha_digitavel === "string" ? p.linha_digitavel.replace(/\D/g, "") : "";
  const valor = typeof p.valor === "number" ? p.valor : typeof p.valor === "string" ? Number(p.valor.replace(/\./g, "").replace(",", ".")) : NaN;
  const venc = typeof p.vencimento === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.vencimento) ? p.vencimento : null;
  return {
    linha_digitavel: [44, 47, 48].includes(digitos.length) ? digitos : null,
    valor: Number.isFinite(valor) && valor > 0 ? Math.round(valor * 100) / 100 : null,
    vencimento: venc,
    beneficiario: texto(p.beneficiario),
    cnpj_beneficiario: texto(p.cnpj_beneficiario),
  };
}

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    // 1) Usuário logado, autorizado e não operador; cota por usuário.
    const sessao = await exigirUsuario(req, { bloquearOperador: true });
    if (sessao instanceof Response) return sessao;
    if (!(await consumirLimite(`ia_boleto:${sessao.user.id}`, 30, 3600))) {
      return resposta(req, falha("Limite de leituras por hora atingido. Tente mais tarde."), 429);
    }

    // 2) Arquivo.
    const body = await lerJson(req, MAX_BASE64 + 2000);
    if (body instanceof Response) return body;
    const image_base64 = typeof body.image_base64 === "string" ? body.image_base64 : "";
    const mime = typeof body.mime === "string" && MIMES.has(body.mime) ? body.mime : "image/jpeg";
    if (!image_base64) return resposta(req, falha("Imagem ausente."), 400);
    if (image_base64.length > MAX_BASE64) return resposta(req, falha("Arquivo grande demais (máximo 10 MB)."), 413);

    // 3) Gemini.
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiKey) return resposta(req, falha("A leitura por foto ainda não está configurada no servidor."), 503);
    const envModel = Deno.env.get("GEMINI_MODEL");
    const models = envModel ? [envModel] : ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];
    let text = "";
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
        break;
      }
      console.error(`Gemini (${model}) ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
      if (resp.status !== 429 && resp.status !== 404) break;
    }
    if (!text) return resposta(req, falha("A IA não conseguiu ler o boleto agora. Tente de novo ou digite a linha."), 502);

    const parsed = extractJSON(text);
    if (!parsed || typeof parsed !== "object") return resposta(req, falha("Não consegui interpretar o retorno da IA."), 502);
    return resposta(req, normalizar(parsed as Record<string, unknown>), 200);
  } catch (e) {
    return erroInterno(req, e);
  }
});
