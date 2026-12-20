// admin-usuarios: gestão de contas (listar, criar, permissões, senha, excluir).
// Antes, QUALQUER conta logada sem "sections" era tratada como admin — inclusive uma conta
// criada pelo cadastro público. Agora só passa quem tem papel "admin" na lista de usuários
// autorizados (seguranca.usuarios_autorizados). Toda ação é auditada e limitada (30/hora).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { auditar, consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta, servico } from "../_shared/seguranca.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const SECOES_OK = new Set(["bip", "compras", "estoque", "producao", "inventario", "vendas"]);
const SENHA_MIN = 10;

function metadados(body: Record<string, unknown>) {
  if (body.role === "operador") {
    const secs = Array.isArray(body.sections) ? body.sections.filter((x) => typeof x === "string" && SECOES_OK.has(x)) : [];
    return { role: "operador", sections: secs.length ? secs : ["bip", "compras", "estoque"] };
  }
  return { role: "admin" };
}

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req, { papeis: ["admin"] });
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`admin_usuarios:${s.user.id}`, 30, 3600, false))) return resposta(req, falha("Muitas ações seguidas. Aguarde."), 429);

    const body = await lerJson(req, 10_000);
    if (body instanceof Response) return body;
    const action = String(body.action ?? "");
    const id = typeof body.id === "string" ? body.id : "";
    const admin = servico().auth.admin;
    const log = (acao: string, detalhe?: unknown) => auditar(`USUARIOS_${acao}`, { ator: s.user.id, ip: s.ip, alvo: "auth.users", alvoId: id || undefined, detalhe });

    if (action === "list") {
      const { data, error } = await admin.listUsers();
      if (error) return erroInterno(req, error);
      const users = (data?.users ?? []).map((u) => {
        const secs = (u.app_metadata as Record<string, unknown>)?.sections;
        const isOp = (u.app_metadata as Record<string, unknown>)?.role === "operador";
        return { id: u.id, email: u.email, role: isOp ? "operador" : "admin", sections: isOp && Array.isArray(secs) ? secs : null, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at ?? null };
      });
      return resposta(req, { ok: true, users });
    }
    if (action === "create") {
      const email = String(body.email ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");
      if (!EMAIL.test(email)) return resposta(req, falha("E-mail inválido."), 400);
      if (password.length < SENHA_MIN) return resposta(req, falha(`Senha mínima de ${SENHA_MIN} caracteres.`), 400);
      const app_metadata = metadados(body);
      const { data, error } = await admin.createUser({ email, password, email_confirm: true, app_metadata });
      if (error) { console.error(error.message); return resposta(req, falha("Não foi possível criar o usuário (e-mail já usado?)."), 400); }
      await auditar("USUARIOS_CRIAR", { ator: s.user.id, ip: s.ip, alvo: "auth.users", alvoId: data.user?.id, detalhe: { papel: app_metadata.role } });
      return resposta(req, { ok: true, id: data.user?.id });
    }
    if (!UUID.test(id)) return resposta(req, falha("Usuário inválido."), 400);
    if (action === "update_perms") {
      if (id === s.user.id && body.role === "operador") return resposta(req, falha("Você não pode rebaixar a própria conta."), 400);
      const app_metadata = metadados(body);
      const { error } = await admin.updateUserById(id, { app_metadata });
      if (error) return erroInterno(req, error, "Não foi possível atualizar as permissões.", 400);
      await log("PERMISSOES", { papel: app_metadata.role });
      return resposta(req, { ok: true });
    }
    if (action === "set_password") {
      const password = String(body.password ?? "");
      if (password.length < SENHA_MIN) return resposta(req, falha(`Senha mínima de ${SENHA_MIN} caracteres.`), 400);
      const { error } = await admin.updateUserById(id, { password });
      if (error) return erroInterno(req, error, "Não foi possível trocar a senha.", 400);
      await log("SENHA");
      return resposta(req, { ok: true });
    }
    if (action === "delete") {
      if (id === s.user.id) return resposta(req, falha("Você não pode excluir o próprio usuário."), 400);
      const { error } = await admin.deleteUser(id);
      if (error) return erroInterno(req, error, "Não foi possível excluir.", 400);
      await log("EXCLUIR");
      return resposta(req, { ok: true });
    }
    return resposta(req, falha("Ação inválida."), 400);
  } catch (e) {
    return erroInterno(req, e);
  }
});
