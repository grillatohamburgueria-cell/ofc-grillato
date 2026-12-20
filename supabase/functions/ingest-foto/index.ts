// ingest-foto: foto de NOTA/DANFE → IA (Gemini; fallback Anthropic) → nf_entrada/nf_entrada_item.
// Segurança: exige login autorizado (operador pode: rotina de compras); imagem até ~10 MB;
// 40 leituras/hora por usuário (protege a cota da IA); erros da IA não vazam ao navegador.
import { consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta, servico } from "../_shared/seguranca.ts";

const PROMPT = `Você é especialista em documentos fiscais brasileiros (NF-e/DANFE, cupom, nota de venda).
Analise esta imagem e extraia os dados. Retorne SOMENTE JSON válido, sem texto adicional.
{
  "emitente": { "cnpj": "14 dígitos sem formatação ou null", "razao_social": "string ou null", "nome_fantasia": "string ou null" },
  "nota": { "numero": "string ou null", "serie": "string ou null", "data_emissao": "YYYY-MM-DD ou null", "chave_acesso": "44 dígitos ou null", "valor_total": number|null },
  "itens": [ { "num_item": number, "codigo": "string ou null", "ean": "EAN/GTIN sem espaços ou null", "descricao": "string (obrigatório)", "ncm": "string ou null", "unidade": "KG/UN/PCT/CX ou null", "quantidade": number|null, "valor_unitario": number|null, "valor_total": number|null } ],
  "confianca": 0.0
}
Regras: null para campos ilegíveis. Ponto decimal. Extraia TODOS os itens visíveis. Itens cancelados NÃO incluir. Ignore linhas de subtotal/total/troco/pagamento na lista de itens.`;

const MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);
const MAX_BASE64 = 14_000_000;

// deno-lint-ignore no-explicit-any
function extractJSON(text: string): any {
  if (!text) return null;
  const t = text.trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch (_) { /* tenta trecho */ }
  const m = t.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (_) { /* sem JSON */ } }
  return null;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req);
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`ia_foto_nf:${s.user.id}`, 40, 3600))) return resposta(req, falha("Limite de leituras por hora atingido. Tente mais tarde."), 429);
    const sb = servico();

    const body = await lerJson(req, MAX_BASE64 + 2000);
    if (body instanceof Response) return body;
    const imageB64 = String(body.imagem || body.image_base64 || "");
    const mt = String(body.media_type || body.mime || "image/jpeg");
    const mediaType = MIMES.has(mt) ? mt : "image/jpeg";
    if (!imageB64) return resposta(req, falha("Campo 'imagem' (base64) obrigatório."), 400);
    if (!/^[A-Za-z0-9+/=\s]+$/.test(imageB64.slice(0, 2000))) return resposta(req, falha("Imagem inválida."), 400);
    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY") || Deno.env.get("VISION_API_KEY");
    if (!geminiKey && !anthropicKey) return resposta(req, falha("Leitura por IA não configurada no servidor."), 503);

    let rawText = "";
    if (geminiKey) {
      const envModel = Deno.env.get("GEMINI_MODEL");
      const models = envModel ? [envModel] : ["gemini-2.5-flash", "gemini-2.0-flash"];
      for (const model of models) {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mediaType, data: imageB64 } }, { text: PROMPT }] }], generationConfig: { response_mime_type: "application/json", temperature: 0 } }),
        });
        if (resp.ok) { const out = await resp.json(); rawText = (out?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("\n"); break; }
        console.error(`Gemini (${model}) ${resp.status}: ${(await resp.text()).slice(0, 300)}`);
        if (resp.status !== 429 && resp.status !== 404) break;
      }
    } else {
      const model = Deno.env.get("VISION_MODEL") || "claude-3-5-sonnet-20241022";
      const aiRes = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": anthropicKey!, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model, max_tokens: 2048, messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: mediaType, data: imageB64 } }, { type: "text", text: PROMPT }] }] }) });
      if (aiRes.ok) { const aiData = await aiRes.json(); rawText = (aiData.content || []).map((c: { text?: string }) => c.text || "").join("\n"); }
      else console.error(`Anthropic ${aiRes.status}: ${(await aiRes.text()).slice(0, 300)}`);
    }
    if (!rawText) return resposta(req, falha("A IA não conseguiu ler a imagem agora. Tente de novo."), 502);

    const extracted = extractJSON(rawText);
    if (!extracted) return resposta(req, falha("Resposta da IA não é JSON válido."), 422);
    const confianca = Number(extracted.confianca ?? 0);
    const emit = extracted.emitente ?? {}; const nota = extracted.nota ?? {};
    // deno-lint-ignore no-explicit-any
    const itens: any[] = Array.isArray(extracted.itens) ? extracted.itens.slice(0, 300) : [];
    if (!itens.length) return resposta(req, falha("Nenhum item extraído da imagem."), 422);

    const cnpjClean = String(emit.cnpj ?? "").replace(/\D/g, "");
    const chaveReal = (String(nota.chave_acesso ?? "").replace(/\D/g, "").length === 44) ? String(nota.chave_acesso).replace(/\D/g, "") : null;
    const chave = chaveReal || `FOTO_${cnpjClean || "SEM_CNPJ"}_${nota.numero ?? "SN"}_${nota.data_emissao ?? "SDATA"}`;

    let fornId: string | null = null;
    if (cnpjClean) {
      const { data: f } = await sb.from("fornecedores").select("id").eq("cnpj", cnpjClean).maybeSingle();
      if (f) fornId = f.id;
      else { const nome = String(emit.nome_fantasia ?? emit.razao_social ?? "Fornecedor desconhecido").slice(0, 200); const { data: nf } = await sb.from("fornecedores").insert({ nome, cnpj: cnpjClean, ativo: true }).select("id").single(); fornId = nf?.id ?? null; }
    }

    const dupA = await sb.from("nf_entrada").select("id").eq("chave_acesso", chave).maybeSingle();
    const dupB = await sb.from("notas_fiscais").select("id").eq("chave_acesso", chave).maybeSingle();
    if (dupA.data || dupB.data) return resposta(req, { status: "duplicada", chave });

    const { data: ent, error: eEnt } = await sb.from("nf_entrada").insert({
      chave_acesso: chave, chave_gerada: !chaveReal, fornecedor_id: fornId,
      numero_nf: String(nota.numero ?? ""), data_emissao: nota.data_emissao ?? null, valor_total: nota.valor_total ?? null,
      origem: "foto", confianca_extracao: confianca,
    }).select("id").single();
    if (eEnt) throw eEnt;

    let pendentes = 0;
    for (const it of itens) {
      const ean = (it.ean && String(it.ean).toUpperCase() !== "SEM GTIN") ? String(it.ean).replace(/[^0-9]/g, "") : null;
      const dsc = String(it.descricao ?? "").slice(0, 300);
      const { data: dp } = await sb.rpc("match_depara_nf", { p_forn: fornId, p_ean: (ean && ean.length >= 8) ? ean : null, p_desc: dsc });
      const m = Array.isArray(dp) ? dp[0] : dp; const fator = m?.fator_conversao_nf ?? 1;
      const qtd = it.quantidade != null ? Number(it.quantidade) : null;
      if (!m?.id) pendentes++;
      await sb.from("nf_entrada_item").insert({
        nf_entrada_id: ent.id, num_item: it.num_item ?? 0, ean: (ean && ean.length >= 8) ? ean : null,
        descricao_xml: dsc, ncm: it.ncm ?? null, unidade_xml: it.unidade ?? null,
        quantidade: qtd, valor_unitario: it.valor_unitario != null ? Number(it.valor_unitario) : null,
        valor_total: it.valor_total != null ? Number(it.valor_total) : null,
        insumo_id: m?.insumo_id ?? null, depara_id: m?.id ?? null, fator,
        qtd_convertida: qtd != null ? qtd * fator : null, status_match: m?.id ? "auto" : "pendente",
      });
    }
    let notaId = null;
    if (pendentes === 0) { const { data } = await sb.rpc("commit_nf_entrada", { p_id: ent.id }); notaId = data; }

    return resposta(req, {
      status: pendentes === 0 ? "commitada" : "aguardando_depara", confianca, chave, chave_real: !!chaveReal,
      nf_entrada_id: ent.id, nota_fiscal_id: notaId, fornecedor_cnpj: cnpjClean || null,
      itens_extraidos: itens.length, itens_pendentes: pendentes,
      aviso: confianca < 0.7 ? "Confiança baixa — revise os dados" : null,
    });
  } catch (e) {
    return erroInterno(req, e, "Não foi possível importar a foto.");
  }
});
