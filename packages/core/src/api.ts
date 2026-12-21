import type { JarvisAction } from "@brain/shared";
import { BrainError, brtDay, type Brain } from "./brain";
import { applyAction, isAction } from "./actions";
import { executarCrm } from "./crm-acao";
import { sendApproved, suppress } from "./dispatch";
import { integrationsView } from "./integrations";
import { row, rows, run } from "./sql";
import { dashboardData, refreshDados } from "./data";
import { midiaPainel, midiaDetalhe, salvarPremissas } from "./midia";
import { sincronizarMidia } from "./midia-sync";
import { crmPainel } from "./crm-painel";
import { finImportarExtrato, lerExtratoInter } from "./fin-import";
import { aprovarEEnviar, gerarRascunhos, marcarContato } from "./prospeccao-email";
import { autonomosAtivar, autonomosPainel, gerarAutonomos } from "./autonomos";
import { marcarWhatsapp } from "./prospeccao-whatsapp";
import { gscPainelCompleto, sincronizarGsc } from "./gsc";
import { estadoFrescor } from "./frescor";
import { receberReels, reelsContexto } from "./reels";
import { mapaPainel, removerLigacao, removerNo, salvarLigacao, salvarNo, salvarPosicoes } from "./mapa";
import { aquisicaoPainel, definirChurnIgnorar, definirInicioBase, removerCampanha, salvarCampanha, vincular } from "./fin-aquisicao";
import { configurar as instinctConfigurar, painel as instinctPainel, mover as instinctMover, preparar as instinctPreparar, sincronizar as instinctSincronizar } from "./instinct";
import { descobrirPropriedades, gaPainel, propriedadesGa, sincronizarGa } from "./ga";
import { criarLink, planAcao, planPainel } from "./planejamento";
import { entAcao, entPainel } from "./entregas";
import { reuniaoDetalhe, reunioesAcao, reunioesPainel } from "./reunioes";
import { usuarioAtual, makeSession, sessionCookie } from "./auth";
import { listarUsuarios, trocarSenha, usuarioAcao } from "./usuarios";
import { PLANO_CSP, PLANO_HTML, marcarPeloLink, pdfSemana, pegarLink, vistaDoLink } from "./plano-link";
import { liCallback, liUrlAutorizar, liDecidir, liEditar, liGerar, liMarcarPublicado, liPainel, liPublicar } from "./linkedin";
import { decidirPost, editarLegenda, gravarVideo, igContexto, igPainel, publicarPost, receberPost, receberReel, servirMidia, servirVideo, tokenValido } from "./instagram";
import { receberWebhook } from "./webhook-resend";
import { autoSet, rodarRotina, rotinaSet, avancar as prospAvancar, descartar as prospDescartar, enviarAoCrm, iniciarDescoberta, iniciarEnriquecimento, prospeccaoPainel } from "./prospeccao";
import { sincronizarFaturasStripe } from "./fin-stripe";
import { plano27Painel, plano27Salvar } from "./fin-plano27";
import { estrategia27Painel, estrategia27Salvar } from "./estrategia27";
import { dreOficial, removerFiscal, salvarFiscal } from "./fin-dre-oficial";
import { balancoOficial, salvarBalancoConfig } from "./fin-balanco";
import { definirTeste, nomesTeste } from "./fin-teste";
import { margemPorModo, modoConfig, salvarModoConfig } from "./fin-modo";
import { atualizarRelatorios, definirRelatoriosAuto, gerarRelatorios, lerRelatorio, listarRelatorios } from "./fin-relatorios";
import { sincronizarAssinaturasStripe } from "./handlers";
import { conciliar, finAddCobranca, finAddConta, finAddExtrato, finAddManual, finDesfazerPagamento, finClassificarExtrato, finIgnorarExtrato, finPagarConta, finDetalhe, finPainel, finRemoverCobranca, finRemoverConta, finRemoverManual, finSetAliquota, finSetCobranca, finSetPremissas, finNovaVenda, type ContaIn, type ExtratoIn, type VendaIn } from "./fin";
import { TEAMS, AGENTS } from "@brain/shared";
import { gerarLeitura, leituraPainel } from "./leitura";
import { mercadoPainel, sincronizarMercado, sincronizarPacientes, tendenciasPacientes } from "./mercado";
import { enviarRelatorioSemanal } from "./relatorio-semanal";
import { linkDoPsicologo, linksDosPsicologos, paginaDoPsicologo, perfisDoDiretorio, revogarLinkDoPsicologo } from "./diretorio-relatorio";
import { avisarLeadsQuentes } from "./leads-quentes";
import { esquecerContato, aplicarRetencao, POLITICA_HTML } from "./lgpd";

export interface Services {
  brain: Brain;
  env: Record<string, string | undefined>;
  chat?: (text: string, opts?: { voz?: boolean }) => Promise<{ text: string; confirm?: { label: string; action: JarvisAction } }>;
  checkIntegrations?: () => Promise<void>;
  /** fetch usado nos envios (testes trocam por um falso). */
  fetch?: typeof fetch;
  /** HTML da Central já compilada (só o servidor local usa; na Cloudflare quem serve é o Assets). */
  indexHtml?: () => string | null;
  /** O adaptador entrega /api/events (SSE)? Se não, a Central confere o estado de tempos em tempos. */
  sse?: boolean;
  /** Origens extras aceitas além da própria (ex.: o Vite em dev). */
  extraOrigins?: string[];
  /** Devolve uma Response para barrar o pedido (login) ou null para seguir. */
  authorize?: (req: Request, url: URL) => Response | null | Promise<Response | null>;
}

/** Marca só as tags <script> de verdade: o corpo de um script não pode conter "</script>", então pulamos até o fim dele (o bundle tem "<script" dentro de strings). */
function marcarScripts(html: string, nonce: string): string {
  let out = "", i = 0;
  for (;;) {
    const j = html.slice(i).search(/<script(?=[\s>])/);
    if (j < 0) return out + html.slice(i);
    const a = i + j;
    const fim = html.indexOf("</script>", a);
    const f = fim < 0 ? html.length : fim + 9;
    out += html.slice(i, a) + `<script nonce="${nonce}"` + html.slice(a + 7, f);
    i = f;
  }
}

/** Nonce por resposta: só os <script> que o servidor serviu rodam; script injetado por XSS não tem o nonce e é barrado. */
export function comNonce(html: string, csp: string): { html: string; csp: string } {
  const b = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...b));
  return {
    html: marcarScripts(html, nonce),
    csp: csp.replace(/script-src ([^;]*)/, (_m, v: string) => `script-src ${v.replace(/\s*'unsafe-inline'/, "").trim()} 'nonce-${nonce}'`),
  };
}

export const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src 'self' data: https://*.fbcdn.net https://*.cdninstagram.com; media-src 'self' blob: data:; frame-ancestors 'none'";

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

async function readJson(req: Request, max = 64_000): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > max) throw new BrainError("invalid", "Corpo grande demais.");
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new BrainError("invalid", "JSON inválido.");
  }
}

/**
 * A API do Brain em padrão Fetch (Request -> Response). Roda igual no Node e no Worker.
 * Devolve null para o que não é dela (/api/events e arquivos estáticos ficam com o adaptador).
 */
export function createHandler(svc: Services): (req: Request) => Promise<Response | null> {
  const { brain } = svc;
  const snapshot = () => brain.snapshot(integrationsView(brain.db, svc.env, brain.clock()));

  return async (req) => {
    const url = new URL(req.url);
    try {
      // Só a própria origem (ou as extras) pode mandar ordens. Páginas de outros sites não.
      const origin = req.headers.get("origin");
      const allowed = new Set([url.origin, ...(svc.extraOrigins ?? [])]);
      const cors: Record<string, string> = origin ? { "access-control-allow-origin": origin, "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET,POST,OPTIONS" } : {};
      if (origin && !allowed.has(origin)) return json(403, { error: "origem não permitida" });
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

      // Webhook do Resend: público, protegido pela assinatura Svix (não pelo login).
      if (req.method === "POST" && url.pathname === "/api/webhooks/resend") return receberWebhook(brain, svc.env, req);

      // LinkedIn: o navegador volta do login sem o cookie (SameSite), então o retorno é público e protegido pelo state de uso único.
      if (req.method === "GET" && url.pathname === "/api/linkedin/callback") {
        let destino = "/#linkedin";
        try { await liCallback(brain, svc.env, (svc.fetch ?? fetch) as typeof fetch, url.origin, url.searchParams.get("code") ?? "", url.searchParams.get("state") ?? ""); }
        catch (e) { brain.audit("sistema", "li_conexao_falhou", e instanceof Error ? e.message.slice(0, 200) : "erro"); destino = `/?linkedin=erro#linkedin`; }
        return new Response(null, { status: 302, headers: { location: destino } });
      }

      // Relatório de presença digital de um psicólogo: o token do link é o segredo.
      const dl = url.pathname.match(/^\/api\/d\/([0-9a-f]{1,64})\/pagina$/);
      if (dl && req.method === "GET") {
        const cab = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'" };
        try { return new Response(paginaDoPsicologo(brain, svc.env, dl[1]!), { status: 200, headers: cab }); }
        catch (e) { if (e instanceof BrainError) return new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><body style="font:16px sans-serif;padding:32px">${e.message}</body>`, { status: 404, headers: cab }); throw e; }
      }

      // Tarefas da semana compartilhadas com o time: o token do link é o segredo. Só lê e marca como concluída.
      const pl = url.pathname.match(/^\/api\/p\/([\w-]{1,80})(?:\/(pdf|status|pagina))?$/);
      if (pl) {
        const [, token, parte] = pl as unknown as [string, string, string | undefined];
        const sem = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
        try {
          if (req.method === "GET" && parte === "pagina") { pegarLink(brain, token!); const n = comNonce(PLANO_HTML, PLANO_CSP); return new Response(n.html, { status: 200, headers: { ...sem, "content-type": "text/html; charset=utf-8", "content-security-policy": n.csp, "x-content-type-options": "nosniff" } }); }
          if (req.method === "GET" && parte === "pdf") {
            const l = pegarLink(brain, token!);
            const bytes = pdfSemana(brain, l.semana, l.responsavel, `${url.origin}/t/${token}`);
            return new Response(bytes, { status: 200, headers: { ...sem, "content-type": "application/pdf", "content-disposition": `attachment; filename="tarefas-${l.semana}${l.responsavel ? "-" + l.responsavel.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : ""}.pdf"` } });
          }
          if (req.method === "GET" && !parte) return json(200, vistaDoLink(brain, token!), sem);
          if (req.method === "POST" && parte === "status") return json(200, marcarPeloLink(brain, token!, await readJson(req, 2_000)), sem);
        } catch (e) {
          if (e instanceof BrainError) return json(e.code === "not_found" ? 404 : 400, { error: e.message }, sem);
          throw e;
        }
        return json(405, { error: "método não permitido" }, sem);
      }

      // Instagram: imagem pública (o Instagram precisa buscar) e entrega de posts prontos por token próprio, que só enfileira.
      if (req.method === "GET" && url.pathname.startsWith("/api/midia/")) return servirMidia(brain, url.pathname.slice("/api/midia/".length));
      if ((req.method === "GET" || req.method === "HEAD") && url.pathname.startsWith("/api/video/")) return servirVideo(brain, url.pathname.slice("/api/video/".length), req);
      if (url.pathname === "/api/instagram/entrega" || url.pathname === "/api/instagram/contexto") {
        if (!tokenValido(svc.env, req)) return json(401, { error: "token inválido" });
        if (req.method === "GET" && url.pathname.endsWith("/contexto")) return json(200, igContexto(brain));
        if (req.method === "POST" && url.pathname.endsWith("/entrega")) return json(200, receberPost(brain, await readJson(req, 14_000_000), url.origin));
        return json(405, { error: "método não permitido" });
      }

      // Reels da semana: a tarefa de domingo lê o histórico e entrega os reels com roteiro (mesmo token de entrega; só lê e cria reels).
      if (url.pathname === "/api/reels/contexto" || url.pathname === "/api/reels/entrega") {
        if (!tokenValido(svc.env, req)) return json(401, { error: "token inválido" });
        if (req.method === "GET" && url.pathname.endsWith("/contexto")) return json(200, reelsContexto(brain, url.searchParams.get("semana") ?? undefined));
        if (req.method === "POST" && url.pathname.endsWith("/entrega")) return json(200, receberReels(brain, await readJson(req, 400_000)));
        return json(405, { error: "método não permitido" });
      }

      // Política de privacidade: pública (vai no rodapé dos e-mails).
      if (req.method === "GET" && url.pathname === "/api/privacidade") return new Response(POLITICA_HTML(svc.env.PRIVACY_CONTACT ?? "contato@synapsa.chat"), { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });

      const denied = await svc.authorize?.(req, url);
      if (denied) return denied;
      brain.operador = usuarioAtual(req)?.nome ?? null;
      const out = (status: number, body: unknown) => json(status, body, cors);

      if (req.method === "GET" && url.pathname === "/api/health") return out(200, { ok: true, server: "brain-server", llm: brain.llm, sse: svc.sse === true });
      if (req.method === "GET" && url.pathname === "/api/me") return out(200, usuarioAtual(req) ?? { id: "0", nome: "Felipe", email: "", papel: "admin", dono: true, precisaTrocar: false });
      if (url.pathname === "/api/usuarios" || url.pathname === "/api/minha-senha") {
        const eu = usuarioAtual(req);
        if (url.pathname === "/api/usuarios") {
          if (eu && eu.papel !== "admin") return out(403, { error: "Só o administrador gerencia usuários." });
          if (req.method === "GET") return out(200, { usuarios: listarUsuarios(brain) });
          if (req.method === "POST") return out(200, await usuarioAcao(brain, await readJson(req)));
        } else if (req.method === "POST") {
          if (!eu || eu.dono) return out(409, { error: "A senha mestre fica nas configurações do servidor (BRAIN_PASSWORD)." });
          const b = await readJson(req);
          const ver = await trocarSenha(brain, eu.id, String(b.atual ?? ""), String(b.nova ?? ""));
          const cookie = svc.env.SESSION_SECRET ? sessionCookie(await makeSession(svc.env.SESSION_SECRET, brain.clock(), eu.id, ver), url.protocol === "https:") : "";
          return json(200, { ok: true }, { ...cors, ...(cookie ? { "set-cookie": cookie } : {}) });
        }
      }
      if (req.method === "GET" && url.pathname === "/api/state") return out(200, snapshot());
      if (req.method === "GET" && url.pathname === "/api/dashboard") return out(200, dashboardData(brain));
      if (req.method === "GET" && url.pathname === "/api/midia-detalhe") return out(200, midiaDetalhe(brain, url.searchParams.get("tipo") ?? "", url.searchParams.get("metrica") ?? "", url.searchParams.get("de"), url.searchParams.get("ate")));
      if (req.method === "GET" && url.pathname === "/api/midia") return out(200, midiaPainel(brain, url.searchParams.get("de"), url.searchParams.get("ate")));
      if (req.method === "GET" && url.pathname === "/api/mapa") return out(200, mapaPainel(brain));
      if (req.method === "GET" && url.pathname === "/api/estrategia-2027") return out(200, estrategia27Painel(brain.db, brain.clock()));
      if (req.method === "GET" && url.pathname === "/api/financeiro/aquisicao") return out(200, aquisicaoPainel(brain));
      if (req.method === "GET" && url.pathname === "/api/financeiro") return out(200, finPainel(brain.db, brain.clock()));
      if (req.method === "GET" && url.pathname === "/api/financeiro/dre-oficial") return out(200, dreOficial(brain.db, brain.clock()));
      if (req.method === "GET" && url.pathname === "/api/financeiro/plano-2027") return out(200, plano27Painel(brain.db, url.searchParams.get("cenario")));
      if (req.method === "GET" && url.pathname === "/api/financeiro/margem-modo") return out(200, margemPorModo(brain.db, brain.clock()));
      if (req.method === "GET" && url.pathname === "/api/financeiro/relatorios") return out(200, listarRelatorios(brain.db));
      const relId = url.pathname.match(/^\/api\/financeiro\/relatorios\/(\d+)$/);
      if (req.method === "GET" && relId) { const r = lerRelatorio(brain.db, Number(relId[1])); if (!r) throw new BrainError("not_found", "Relatório não encontrado."); return out(200, r); }
      if (req.method === "GET" && url.pathname === "/api/financeiro/teste-nomes") return out(200, { nomes: nomesTeste(brain.db) });
      if (req.method === "GET" && url.pathname === "/api/financeiro/balanco") return out(200, balancoOficial(brain.db, brain.clock()));
      if (req.method === "GET" && url.pathname === "/api/financeiro/detalhe") return out(200, finDetalhe(brain.db, brain.clock(), url.searchParams.get("linha") ?? "", url.searchParams.get("mes") ?? "", url.searchParams.get("base") === "caixa" ? "caixa" : "competencia"));
      if (req.method === "GET" && url.pathname === "/api/voz") return out(200, { neural: !!svc.env.OPENAI_API_KEY, voz: svc.env.VOZ_JARVIS ?? "onyx" });
      if (req.method === "GET" && url.pathname === "/api/instinct") return out(200, instinctPainel(brain, svc.env));
      if (req.method === "GET" && url.pathname === "/api/mercado") return out(200, { ...mercadoPainel(brain, svc.env), pacientes: tendenciasPacientes(brain), relatorioEmail: brain.policy<string>("relatorio_email", "felipeodriosolladalpra@gmail.com"), relatorioUltimo: brain.policy<string>("relatorio_semanal_ultimo", "") });
      if (req.method === "GET" && url.pathname === "/api/leitura") return out(200, { ...leituraPainel(brain), temChave: !!(svc.env.OPENAI_API_KEY || svc.env.ANTHROPIC_API_KEY) });
      if (req.method === "GET" && url.pathname === "/api/frescor") return out(200, estadoFrescor(brain, svc.env));
      if (req.method === "GET" && url.pathname === "/api/diretorio/psicologos") return out(200, { ...perfisDoDiretorio(brain, svc.env), links: linksDosPsicologos(brain) });
      if (req.method === "GET" && url.pathname === "/api/seo") return out(200, { ...(await gscPainelCompleto(brain, svc.env, (svc.fetch ?? fetch) as typeof fetch)), ga: gaPainel(brain, svc.env) });
      if (req.method === "GET" && url.pathname === "/api/planejamento/pdf") {
        const sm = url.searchParams.get("semana") ?? planPainel(brain).semana, rp = url.searchParams.get("responsavel") ?? "";
        const tk = criarLink(brain, planPainel(brain, sm).semana, rp);
        return new Response(pdfSemana(brain, sm, rp, `${url.origin}/t/${tk}`), { status: 200, headers: { ...cors, "content-type": "application/pdf", "content-disposition": `attachment; filename="tarefas-${sm}.pdf"`, "cache-control": "no-store" } });
      }
      if (req.method === "GET" && url.pathname === "/api/planejamento") return out(200, planPainel(brain, url.searchParams.get("semana") ?? undefined));
      if (req.method === "GET" && url.pathname === "/api/entregas") return out(200, entPainel(brain));
      if (req.method === "GET" && url.pathname === "/api/reunioes") return out(200, reunioesPainel(brain, { tipo: url.searchParams.get("tipo") ?? undefined, busca: url.searchParams.get("busca") ?? undefined }));
      if (req.method === "GET" && url.pathname === "/api/reunioes/ver") return out(200, reuniaoDetalhe(brain, url.searchParams.get("id") ?? ""));
      if (req.method === "GET" && url.pathname === "/api/instagram") return out(200, igPainel(brain, svc.env));
      if (req.method === "GET" && url.pathname === "/api/linkedin") return out(200, liPainel(brain, svc.env));
      if (req.method === "GET" && url.pathname === "/api/prospeccao") return out(200, prospeccaoPainel(brain, svc.env));
      if (req.method === "GET" && url.pathname === "/api/autonomos") return out(200, autonomosPainel(brain));
      if (req.method === "GET" && url.pathname === "/api/crm/painel") {
        try {
          return out(200, await crmPainel(svc.env, brain.clock(), (u, i) => (svc.fetch ?? fetch)(u, i), { atualizar: url.searchParams.get("atualizar") === "1" }));
        } catch (e) {
          throw new BrainError("invalid", e instanceof Error ? e.message : "Não consegui ler o CRM.");
        }
      }
      if (req.method === "GET" && url.pathname === "/api/team-feed") {
        const team = TEAMS.find((t) => t.id === url.searchParams.get("team"));
        if (!team) return out(404, { error: "Equipe não encontrada." });
        const ids = AGENTS.filter((a) => team.areas.includes(a.area)).map((a) => a.id);
        const marks = ids.map(() => "?").join(",");
        const runs = rows(brain.db, `select id, agent_id, task, status, requested_by, created_at, finished_at, cost_brl, result, error from agent_runs where agent_id in (${marks}) order by id desc limit 40`, ...ids);
        const deliverables = rows(brain.db, `select id, run_id, agent_id, title, body, at from deliverables where agent_id in (${marks}) order by id desc limit 20`, ...ids);
        return out(200, { runs, deliverables });
      }
      if (req.method === "GET" && url.pathname === "/api/subscriptions")
        return out(200, { subscriptions: rows(brain.db, "select source, external_id, label, status, list_price_brl, effective_price_brl, discount_ends_at, origin from subscriptions order by source, external_id") });

      if (req.method === "GET" && !url.pathname.startsWith("/api/")) {
        if (!svc.indexHtml) return null;
        const html = svc.indexHtml();
        if (!html) return new Response("A Central ainda não foi compilada. Rode: npm run build", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
        const n = comNonce(html, CSP); return new Response(n.html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": n.csp } });
      }
      if (req.method !== "POST") return url.pathname === "/api/events" ? null : out(404, { error: "não encontrado" });
      // Reel: o arquivo de vídeo vem cru no corpo (não é JSON) e é guardado em partes.
      const igVideo = url.pathname.match(/^\/api\/instagram\/([\w-]+)\/video$/);
      if (igVideo && req.method === "POST") {
        const r = await gravarVideo(brain, igVideo[1]!, req.body, Number(req.headers.get("content-length")));
        return out(200, { ...igPainel(brain, svc.env), message: `Vídeo enviado (${Math.round(r.bytes / 1048576)} MB).` });
      }
      const body = await readJson(req, url.pathname === "/api/financeiro/importar" || url.pathname === "/api/financeiro/importar-extrato" || url.pathname === "/api/reunioes" ? 2_000_000 : 64_000);

      const decide = url.pathname.match(/^\/api\/proposals\/([\w-]+)\/decide$/);
      if (decide) {
        const to = body.to;
        if (to !== "aprovada" && to !== "rejeitada") throw new BrainError("invalid", "Decisão inválida.");
        brain.decide(decide[1]!, to);
        // A decisão já valeu. Se o envio falhar, o erro volta junto com o estado novo.
        let envio: string | undefined;
        let envioErro: string | undefined;
        if (to === "aprovada" && body.enviar === true) {
          try {
            envio = await sendApproved(brain, svc.env, decide[1]!, svc.fetch);
          } catch (e) {
            if (!(e instanceof BrainError)) throw e;
            envioErro = e.message;
          }
        }
        return out(200, { ...snapshot(), ...(envio ? { envio } : {}), ...(envioErro ? { envioErro } : {}) });
      }
      const send = url.pathname.match(/^\/api\/proposals\/([\w-]+)\/send$/);
      if (send) {
        const message = await sendApproved(brain, svc.env, send[1]!, svc.fetch);
        return out(200, { message, snapshot: snapshot() });
      }
      if (url.pathname === "/api/planejamento") return out(200, planAcao(brain, body));
      if (url.pathname === "/api/entregas") return out(200, entAcao(brain, body));
      if (url.pathname === "/api/reunioes") return out(200, reunioesAcao(brain, body));
      if (url.pathname === "/api/instagram/reel") {
        const r = receberReel(brain, body, url.origin);
        return out(200, { ...igPainel(brain, svc.env), id: r.id });
      }
      if (url.pathname === "/api/instagram/auto") {
        brain.setPolicy("ig_auto_publicar", body.ligado === true);
        brain.audit("voce", body.ligado === true ? "ig_auto_ligou" : "ig_auto_desligou", "publicação automática do Instagram");
        return out(200, igPainel(brain, svc.env));
      }
      const igAcao = url.pathname.match(/^\/api\/instagram\/([\w-]+)\/(aprovar|rejeitar|publicar|legenda)$/);
      if (igAcao) {
        const [, pid, acao] = igAcao as unknown as [string, string, string];
        let message = "";
        if (acao === "aprovar" || acao === "rejeitar") decidirPost(brain, pid, acao, String(body.motivo ?? ""));
        if (acao === "legenda") editarLegenda(brain, pid, String(body.legenda ?? ""));
        if (acao === "publicar" || (acao === "aprovar" && body.publicarAgora === true)) message = await publicarPost(brain, svc.env, pid, (svc.fetch ?? fetch) as typeof fetch);
        return out(200, { ...igPainel(brain, svc.env), message });
      }
      if (req.method === "POST" && url.pathname === "/api/linkedin/conectar") return out(200, { url: liUrlAutorizar(brain, svc.env, url.origin, body.alvo === "organizacao" ? "organizacao" : "pessoa") });
      if (url.pathname === "/api/linkedin/gerar") {
        const r = await liGerar(brain, svc.env, (svc.fetch ?? fetch) as typeof fetch, { forcar: true });
        return out(200, { ...liPainel(brain, svc.env), message: r ? `Post novo: ${r.categoria}.` : "" });
      }
      const liAcao = url.pathname.match(/^\/api\/linkedin\/([\w-]+)\/(aprovar|rejeitar|publicar|texto|postei)$/);
      if (liAcao) {
        const [, pid, acao] = liAcao as unknown as [string, string, string];
        let message = "";
        if (acao === "aprovar" || acao === "rejeitar") liDecidir(brain, pid, acao, String(body.motivo ?? ""));
        if (acao === "texto") liEditar(brain, pid, String(body.texto ?? ""));
        if (acao === "postei") liMarcarPublicado(brain, pid);
        if (acao === "publicar" || (acao === "aprovar" && body.publicarAgora === true)) message = await liPublicar(brain, svc.env, pid, (svc.fetch ?? fetch) as typeof fetch);
        return out(200, { ...liPainel(brain, svc.env), message });
      }
      if (url.pathname === "/api/seo/sincronizar") {
        const f = (svc.fetch ?? fetch) as typeof fetch;
        const gsc = await sincronizarGsc(brain, svc.env, f, { forcar: true });
        const ga = await sincronizarGa(brain, svc.env, f, { forcar: true }).catch((e) => `GA4 com problema: ${e instanceof Error ? e.message : String(e)}`);
        return out(200, { message: `${gsc} ${ga}` });
      }
      if (url.pathname === "/api/seo/ga") {
        const f = (svc.fetch ?? fetch) as typeof fetch;
        const b = body as { site?: string; propriedade?: string; descobrir?: boolean };
        if (b.descobrir) {
          try {
            const d = await descobrirPropriedades(brain, svc.env, f);
            if (Object.keys(d.achadas).length) brain.setPolicy("ga_propriedades", { ...propriedadesGa(brain), ...d.achadas });
            return out(200, { achadas: d.achadas, vistas: d.vistas, message: Object.keys(d.achadas).length ? "Propriedades encontradas e salvas." : d.vistas.length ? "A conta enxerga propriedades, mas nenhuma mede os sites da Synapsa." : "A conta de serviço ainda não enxerga nenhuma propriedade." });
          } catch (e) {
            return out(200, { achadas: {}, vistas: [], message: e instanceof Error ? e.message : String(e) });
          }
        }
        if (b.site && /^\d{6,14}$/.test(String(b.propriedade ?? "").trim())) {
          brain.setPolicy("ga_propriedades", { ...propriedadesGa(brain), [b.site]: String(b.propriedade).trim() });
          brain.emit("change");
          return out(200, { message: "Propriedade salva." });
        }
        return out(400, { message: "Informe o site e o número da propriedade (só dígitos), ou peça para descobrir." });
      }
      if (req.method === "POST" && url.pathname === "/api/diretorio/psicologos/link") {
        const b = (await readJson(req, 2_000)) as { slug?: string; revogar?: boolean };
        try {
          if (b.revogar) { revogarLinkDoPsicologo(brain, String(b.slug ?? "")); return out(200, { ok: true }); }
          return out(200, { ...linkDoPsicologo(brain, svc.env, String(b.slug ?? "")), caminho: "/d/" });
        } catch (e) { if (e instanceof BrainError) return out(400, { error: e.message }); throw e; }
      }
      if (req.method === "POST" && url.pathname === "/api/leads-quentes/avisar") {
        try { return out(200, { message: `${await avisarLeadsQuentes(brain, svc.env, (svc.fetch ?? fetch) as typeof fetch)} avisos enviados.` }); } catch (e) { return out(200, { message: e instanceof Error ? e.message : String(e) }); }
      }
      if (url.pathname === "/api/mercado/pacientes") {
        try { return out(200, { message: await sincronizarPacientes(brain, (svc.fetch ?? fetch) as typeof fetch, { forcar: true }) }); } catch (e) { return out(200, { message: e instanceof Error ? e.message : String(e) }); }
      }
      if (url.pathname === "/api/relatorio/semanal/enviar") {
        try { return out(200, { message: await enviarRelatorioSemanal(brain, svc.env, (svc.fetch ?? fetch) as typeof fetch, { forcar: true }) }); } catch (e) { return out(200, { message: e instanceof Error ? e.message : String(e) }); }
      }
      if (url.pathname === "/api/mercado/sincronizar") {
        try { return out(200, { message: await sincronizarMercado(brain, (svc.fetch ?? fetch) as typeof fetch, { forcar: true }) }); } catch (e) { return out(200, { message: e instanceof Error ? e.message : String(e) }); }
      }
      if (url.pathname === "/api/leitura/gerar") {
        try { const l = await gerarLeitura(brain, svc.env, (svc.fetch ?? fetch) as typeof fetch, { forcar: true }); return out(200, { ...leituraPainel(brain), message: l ? "Leitura atualizada." : "Sem leitura." }); } catch (e) { return out(200, { ...leituraPainel(brain), message: e instanceof Error ? e.message : String(e) }); }
      }
      if (url.pathname === "/api/lgpd/esquecer") {
        const eu = usuarioAtual(req);
        if (eu && eu.papel !== "admin") return out(403, { error: "Só o administrador apaga dados de contatos." });
        if (!body.confirmar) return out(409, { error: "Confirme a exclusão: isso não dá para desfazer." });
        return out(200, esquecerContato(brain, { prospectId: body.prospectId ? Number(body.prospectId) : undefined, email: body.email ? String(body.email) : undefined, whatsapp: body.whatsapp ? String(body.whatsapp) : undefined }, "voce", body.bloquear !== false));
      }
      if (url.pathname === "/api/lgpd/retencao") return out(200, { removidos: aplicarRetencao(brain) });
      if (url.pathname.startsWith("/api/prospeccao/")) {
        const rota = url.pathname.slice("/api/prospeccao/".length);
        const f = (u: string | URL | Request, i?: RequestInit) => (svc.fetch ?? fetch)(u as string, i);
        const ids = () => (Array.isArray(body.ids) ? body.ids.map(Number).filter((x: number) => Number.isInteger(x) && x > 0) : []);
        if (rota === "descoberta") return out(200, { message: await iniciarDescoberta(brain, svc.env, { regiao: String(body.regiao ?? ""), busca: body.busca ? String(body.busca) : undefined, maximo: body.maximo ? Number(body.maximo) : undefined, tipo: body.tipo === "autonomo" ? "autonomo" : "clinica" }, f as typeof fetch) });
        if (rota === "enriquecer") return out(200, { message: await iniciarEnriquecimento(brain, svc.env, ids().length ? ids() : null, f as typeof fetch) });
        if (rota === "avancar") return out(200, await prospAvancar(brain, svc.env, f as typeof fetch));
        if (rota === "enviar-crm") return out(200, await enviarAoCrm(brain, svc.env, ids(), f as typeof fetch));
        if (rota === "auto") return out(200, autoSet(brain, { ativo: body.ativo === undefined ? undefined : body.ativo === true, notaMin: body.notaMin === undefined ? undefined : Number(body.notaMin), limiteDia: body.limiteDia === undefined ? undefined : Number(body.limiteDia) }));
        if (rota === "rotina") return out(200, rotinaSet(brain, { ativo: body.ativo === undefined ? undefined : body.ativo === true, maximo: body.maximo === undefined ? undefined : Number(body.maximo) }));
        if (rota === "instinct/sincronizar") return out(200, { message: await instinctSincronizar(brain, svc.env, f as typeof fetch) });
        if (rota === "instinct/mover") return out(200, await instinctMover(brain, svc.env, String(body.chave ?? ""), String(body.status ?? ""), f as typeof fetch));
        if (rota === "instinct/preparar") return out(200, { message: await instinctPreparar(brain, svc.env, f as typeof fetch) });
        if (rota === "instinct/config") return out(200, instinctConfigurar(brain, String(body.planilha ?? "")));
        if (rota === "rotina/rodar") return out(200, { message: await rodarRotina(brain, svc.env, f as typeof fetch, { forcar: true }) });
        if (rota === "emails/gerar") return out(200, gerarRascunhos(brain));
        if (rota === "autonomos/ativar") return out(200, autonomosAtivar(brain, body.ativo === true));
        if (rota === "autonomos/gerar") return out(200, gerarAutonomos(brain));
        if (rota === "emails/enviar") return out(200, await aprovarEEnviar(brain, svc.env, Array.isArray(body.ids) ? body.ids.map(String) : [], f as typeof fetch));
        if (rota === "contato") { marcarContato(brain, Number(body.id), body.acao === "sair" ? "sair" : "respondeu"); return out(200, { ok: true }); }
        if (rota === "whatsapp") { marcarWhatsapp(brain, Number(body.id), Number(body.etapa), body.acao === "pular" ? "pular" : "enviado"); return out(200, { ok: true }); }
        if (rota === "descartar") { prospDescartar(brain, Number(body.id), body.descartar !== false); return out(200, { ok: true }); }
      }
      if (req.method === "POST" && url.pathname === "/api/estrategia-2027") { const r = estrategia27Salvar(brain.db, brain.clock(), body); brain.audit("voce", "estrategia27_salva"); return out(200, r); }
      if (url.pathname.startsWith("/api/mapa/")) {
        const rota = url.pathname.slice("/api/mapa/".length);
        const idDe = () => { const id = Number(body.id); if (!Number.isInteger(id) || id < 1) throw new BrainError("invalid", "Falta o id."); return id; };
        if (rota === "no") return out(200, { id: salvarNo(brain, body as never) });
        if (rota === "posicoes") return out(200, { salvos: salvarPosicoes(brain, body.posicoes) });
        if (rota === "no/remover") { removerNo(brain, idDe()); return out(200, { ok: true }); }
        if (rota === "ligacao") return out(200, { id: salvarLigacao(brain, body as never) });
        if (rota === "ligacao/remover") { removerLigacao(brain, idDe()); return out(200, { ok: true }); }
      }
      if (url.pathname.startsWith("/api/financeiro/")) {
        const rota = url.pathname.slice("/api/financeiro/".length);
        const agora = brain.clock();
        const idDe = () => {
          const id = Number(body.id);
          if (!Number.isInteger(id) || id < 1) throw new BrainError("invalid", "Falta o id da conta.");
          return id;
        };
        if (rota === "modo-config") { const r = salvarModoConfig(brain.db, body); brain.audit("voce", "fin_modo_config", `${r.clinicas.length} clinicas, ${r.custos.length} regras`); atualizarRelatorios(brain.db, agora); return out(200, margemPorModo(brain.db, agora)); }
        if (rota === "relatorios/gerar") { const r = gerarRelatorios(brain.db, agora, "manual", true); brain.audit("voce", "fin_relatorios_gerados", r.gerados.join(",")); return out(200, listarRelatorios(brain.db)); }
        if (rota === "relatorios/auto") { definirRelatoriosAuto(brain.db, body.ativo !== false); return out(200, listarRelatorios(brain.db)); }
        if (rota === "plano-2027") { plano27Salvar(brain.db, body); brain.audit("voce", "fin_plano27_salvo", "plano 2027"); return out(200, plano27Painel(brain.db, null)); }
        if (rota === "fiscal") { const mes = salvarFiscal(brain.db, agora, body as never); brain.audit("voce", "fin_fiscal_salvo", mes); atualizarRelatorios(brain.db, agora); return out(200, dreOficial(brain.db, agora)); }
        if (rota === "teste-nomes") { const r = definirTeste(brain.db, body.nomes); brain.audit("voce", "fin_stripe_teste", r.nomes.join(", ").slice(0, 200)); return out(200, r); }
        if (rota === "balanco-config") { salvarBalancoConfig(brain.db, body as never); atualizarRelatorios(brain.db, agora); brain.audit("voce", "fin_balanco_config", JSON.stringify(body).slice(0, 200)); return out(200, balancoOficial(brain.db, agora)); }
        if (rota === "fiscal/remover") { removerFiscal(brain.db, body.mes); return out(200, dreOficial(brain.db, agora)); }
        if (rota === "campanha") return out(200, { id: salvarCampanha(brain, body as never) });
        if (rota === "churn-ignorar") { definirChurnIgnorar(brain, (body as { assinaturas?: unknown }).assinaturas); return out(200, { ok: true }); }
        if (rota === "inicio-base") { definirInicioBase(brain, (body as { inicio?: unknown }).inicio); return out(200, { ok: true }); }
        if (rota === "campanha/remover") { removerCampanha(brain, idDe()); return out(200, { ok: true }); }
        if (rota === "origem") { vincular(brain, body as never); return out(200, { ok: true }); }
        if (rota === "importar") {
          const resumo: Record<string, unknown> = {};
          if (body.extrato !== undefined) {
            if (!Array.isArray(body.extrato)) throw new BrainError("invalid", "extrato precisa ser uma lista.");
            resumo.extrato = finAddExtrato(brain.db, agora, body.extrato as ExtratoIn[], typeof body.fonte === "string" ? body.fonte.slice(0, 20) : "importado");
          }
          if (body.contas !== undefined) {
            if (!Array.isArray(body.contas)) throw new BrainError("invalid", "contas precisa ser uma lista.");
            let criadas = 0;
            for (const c of body.contas as ContaIn[]) criadas += finAddConta(brain.db, agora, c).criadas;
            resumo.contas = { criadas };
          }
          if (body.cobrancas !== undefined) {
            if (!Array.isArray(body.cobrancas)) throw new BrainError("invalid", "cobrancas precisa ser uma lista.");
            const antes = finPainel(brain.db, agora).cobrancas;
            for (const c of body.cobrancas as { nome: string; valor: number; dia: number; forma?: string }[]) {
              if (antes.some((x) => x.nome === String(c.nome ?? "").trim())) continue;
              finAddCobranca(brain.db, agora, c);
            }
            resumo.cobrancas = (body.cobrancas as unknown[]).length;
          }
          if (body.aliquota !== undefined) finSetAliquota(brain.db, Number(body.aliquota));
          resumo.conciliadas = conciliar(brain.db);
          brain.audit("voce", "financeiro_importar", undefined, resumo);
          return out(200, { resumo, painel: finPainel(brain.db, agora) });
        }
        if (rota === "importar-extrato") {
          const lido = lerExtratoInter(String(body.texto ?? ""));
          const r = finImportarExtrato(brain.db, agora, lido, (n) => finAddExtrato(brain.db, agora, n, "inter"));
          const conciliadas = conciliar(brain.db);
          brain.audit("voce", "financeiro_importar_extrato", undefined, { ...r, conciliadas });
          atualizarRelatorios(brain.db, agora);
          return out(200, { resumo: { ...r, conciliadas }, painel: finPainel(brain.db, agora) });
        }
        if (rota === "conta") {
          const r = finAddConta(brain.db, agora, body.conta as ContaIn);
          conciliar(brain.db);
          brain.audit("voce", "financeiro_conta_nova", undefined, { criadas: r.criadas });
          return out(200, { ...r, painel: finPainel(brain.db, agora) });
        }
        if (rota === "venda") {
          const r = finNovaVenda(brain.db, agora, body.venda as VendaIn);
          brain.audit("voce", "financeiro_venda", String((body.venda as VendaIn)?.cliente ?? ""), r);
          brain.emit("change");
          return out(200, { ...r, painel: finPainel(brain.db, agora) });
        }
        if (rota === "conta/pagar") {
          finPagarConta(brain.db, idDe(), String(body.pagoEm ?? ""), body.valor === undefined ? undefined : Number(body.valor));
          brain.audit("voce", "financeiro_pago", String(body.id));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "conta/desfazer") {
          finDesfazerPagamento(brain.db, idDe());
          brain.audit("voce", "financeiro_desfeito", String(body.id));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "conta/remover") {
          finRemoverConta(brain.db, idDe());
          brain.audit("voce", "financeiro_removido", String(body.id));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "cobranca") {
          const c = body.cobranca as { nome: string; valor: number; dia: number; forma?: string };
          finAddCobranca(brain.db, agora, { nome: String(c?.nome ?? ""), valor: Number(c?.valor), dia: Number(c?.dia), forma: c?.forma });
          brain.audit("voce", "financeiro_cobranca_nova");
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "cobranca/ativar") {
          finSetCobranca(brain.db, idDe(), body.ativa === true);
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "cobranca/remover") {
          finRemoverCobranca(brain.db, idDe());
          brain.audit("voce", "financeiro_cobranca_removida", String(body.id));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "lancamento") {
          finAddManual(brain.db, agora, body.lancamento as ExtratoIn);
          brain.audit("voce", "financeiro_lancamento_avulso");
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "stripe/sincronizar") {
          let r: { ok: boolean; faturas: number; erro?: string };
          try {
            if (svc.env.STRIPE_READ_KEY) await sincronizarAssinaturasStripe(brain, svc.env, agora);
            r = await sincronizarFaturasStripe(brain, svc.env, (svc.fetch ?? fetch) as typeof fetch);
          } catch (e) {
            r = { ok: false, faturas: 0, erro: e instanceof Error ? e.message : String(e) };
          }
          if (r.ok) brain.audit("voce", "financeiro_stripe_faturas", String(r.faturas));
          return out(r.ok ? 200 : 502, { ...r, painel: finPainel(brain.db, agora) });
        }
        if (rota === "extrato/categoria") {
          finClassificarExtrato(brain.db, idDe(), String(body.categoria ?? ""), typeof body.descricao === "string" ? body.descricao : undefined);
          brain.audit("voce", "financeiro_extrato_classificado", String(body.id));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "extrato/ignorar") {
          finIgnorarExtrato(brain.db, idDe(), body.ignorar !== false);
          brain.audit("voce", body.ignorar === false ? "financeiro_extrato_reativado" : "financeiro_extrato_ignorado", String(body.id));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "lancamento/remover") {
          finRemoverManual(brain.db, idDe());
          brain.audit("voce", "financeiro_lancamento_removido", String(body.id));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "premissas") {
          const p = (body.premissas ?? {}) as Record<string, unknown>;
          const num = (v: unknown) => (v === undefined ? undefined : Number(v));
          finSetPremissas(brain.db, { novosPorMes: num(p.novosPorMes), precoNovo: num(p.precoNovo), churn: num(p.churn), aliquotaImpostos: num(p.aliquotaImpostos), custoMensal: p.custoMensal === undefined ? undefined : p.custoMensal === null || p.custoMensal === "" ? null : Number(p.custoMensal) });
          brain.audit("voce", "financeiro_premissas");
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        if (rota === "config") {
          finSetAliquota(brain.db, Number(body.aliquota));
          return out(200, { painel: finPainel(brain.db, agora) });
        }
        return out(404, { error: "não encontrado" });
      }
      if (url.pathname === "/api/consents") {
        const ref = String(body.contact_ref ?? "").trim();
        const channel = body.channel === "whatsapp" ? "whatsapp" : "email";
        if (!ref) throw new BrainError("invalid", "Falta o contato.");
        if (body.revogar === true) {
          run(brain.db, "update consents set revoked_at = ? where contact_ref = ? and channel = ?", brain.clock(), ref, channel);
          if (channel === "email") suppress(brain, ref, "pediu para sair");
        } else {
          run(brain.db, "insert into consents (contact_ref, channel, granted_at, revoked_at) values (?, ?, ?, null) on conflict(contact_ref, channel) do update set revoked_at = null, granted_at = excluded.granted_at", ref, channel, brain.clock());
        }
        brain.audit("voce", body.revogar === true ? "consent_revogado" : "consent_registrado", `${channel}:${ref}`);
        return out(200, { ok: true });
      }
      if (url.pathname === "/api/actions") {
        if (!isAction(body.action)) throw new BrainError("invalid", "Ação inválida.");
        if (body.action.type === "crm") {
          const message = await executarCrm(svc.env, svc.fetch ?? fetch, body.action);
          brain.audit("voce", "crm_escrita", body.action.op);
          return out(200, { message, snapshot: snapshot() });
        }
        const message = applyAction(brain, body.action);
        return out(200, { message, snapshot: snapshot() });
      }
      if (url.pathname === "/api/refresh-data") {
        const avisos = await refreshDados(brain, svc.env);
        try {
          if (svc.env.STRIPE_READ_KEY) await sincronizarAssinaturasStripe(brain, svc.env, brain.clock());
        } catch (e) {
          avisos.push(`stripe: ${e instanceof Error ? e.message : String(e)}`);
        }
        const diag = await sincronizarMidia(brain, svc.env, { dias: Number(body.dias) || 90 });
        for (const d of diag.filter((x) => !x.ok)) avisos.push(`${d.parte}: ${d.erro}`);
        return out(200, { avisos, dashboard: dashboardData(brain), midia: midiaPainel(brain, body.de, body.ate) });
      }
      if (url.pathname === "/api/midia/premissas") {
        salvarPremissas(brain, { conversaoLeadCliente: Number(body.conversaoLeadCliente), retencaoMeses: Number(body.retencaoMeses), razaoLtvCac: Number(body.razaoLtvCac) });
        return out(200, midiaPainel(brain, body.de, body.ate));
      }
      if (url.pathname === "/api/subscriptions/renomear") {
        // Troca o nome de uma assinatura informada (Pix/manual) e, se pedir, o nome das contas dela no financeiro.
        const source = body.source === "manual" ? "manual" : "pix";
        const id = String(body.id ?? "");
        const label = String(body.label ?? "").trim().slice(0, 80);
        if (!id || !label) throw new BrainError("invalid", "Informe a assinatura e o nome.");
        const cur = row<{ origin: string }>(brain.db, "select origin from subscriptions where source = ? and external_id = ?", source, id);
        if (!cur) throw new BrainError("not_found", "Assinatura não encontrada.");
        if (cur.origin !== "informado") throw new BrainError("invalid", "Só assinaturas informadas por você podem ser renomeadas aqui.");
        run(brain.db, "update subscriptions set label = ?, updated_at = ? where source = ? and external_id = ?", label, brain.clock(), source, id);
        if (typeof body.contaDe === "string" && body.contaDe.trim()) run(brain.db, "update fin_contas set descricao = ? where descricao = ?", label, body.contaDe.trim());
        if (typeof body.contaPrefixo === "string" && body.contaPrefixo.trim()) run(brain.db, "update fin_contas set descricao = ? || substr(descricao, ?) where descricao like ? || '%'", label, body.contaPrefixo.trim().length + 1, body.contaPrefixo.trim());
        brain.audit("voce", "renomear_assinatura", `${source}:${id}`, { label });
        brain.emit("change");
        return out(200, snapshot());
      }
      if (url.pathname === "/api/subscriptions/add") {
        // Receita que não passa pelo Stripe (Pix, por exemplo), informada por você.
        const source = body.source === "manual" ? "manual" : "pix";
        const label = String(body.label ?? "").trim().slice(0, 80);
        const eff = Number(body.effective_price_brl);
        const list = Number(body.list_price_brl ?? body.effective_price_brl);
        if (!label || !Number.isFinite(eff) || eff <= 0 || eff > 100_000 || !Number.isFinite(list) || list < eff) throw new BrainError("invalid", "Informe nome e valores válidos.");
        const id = `${source}-${crypto.randomUUID().slice(0, 8)}`;
        run(brain.db, "insert into subscriptions (source, external_id, label, list_price_brl, effective_price_brl, discount_ends_at, status, origin, updated_at) values (?, ?, ?, ?, ?, null, 'active', 'informado', ?)", source, id, label, list, eff, brain.clock());
        brain.audit("voce", "adicionar_assinatura_informada", `${source}:${id}`, { label, eff });
        brain.emit("change");
        return out(200, snapshot());
      }
      if (url.pathname === "/api/subscriptions/remove") {
        // Só some o que foi informado à mão. O que veio do Stripe volta na próxima leitura, então não se apaga.
        const source = String(body.source ?? "");
        const id = String(body.external_id ?? "");
        const cur = row<{ origin: string }>(brain.db, "select origin from subscriptions where source = ? and external_id = ?", source, id);
        if (!cur) throw new BrainError("not_found", "Assinatura não encontrada.");
        if (cur.origin !== "informado") throw new BrainError("invalid", "Só dá para remover o que foi informado à mão.");
        run(brain.db, "delete from subscriptions where source = ? and external_id = ?", source, id);
        brain.audit("voce", "remover_assinatura_informada", `${source}:${id}`);
        brain.emit("change");
        return out(200, snapshot());
      }
      if (url.pathname === "/api/chat") {
        const text = String(body.text ?? "").trim().slice(0, 2000);
        if (!text) throw new BrainError("invalid", "Mensagem vazia.");
        if (!svc.chat) return out(501, { error: "Jarvis indisponível" });
        const reply = await svc.chat(text, { voz: body.voz === true });
        return out(200, { reply, snapshot: snapshot() });
      }
      if (url.pathname === "/api/voz/falar") {
        // Voz neural do Jarvis (OpenAI). Limite diário para um loop de áudio não gastar sem você ver.
        const chave = svc.env.OPENAI_API_KEY;
        if (!chave) return out(501, { error: "Sem OPENAI_API_KEY: uso a voz do navegador." });
        const texto = String(body.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 1200);
        if (!texto) throw new BrainError("invalid", "Nada para falar.");
        const hoje = brtDay(brain.clock());
        const uso = brain.policy<{ dia: string; n: number }>("voz_uso", { dia: hoje, n: 0 });
        const n = uso.dia === hoje ? uso.n : 0;
        const teto = Number(svc.env.VOZ_TETO_DIA ?? 600);
        if (n >= teto) return out(429, { error: `Limite diário de voz neural (${teto} falas) atingido: uso a voz do navegador.` });
        const r = await ((svc.fetch ?? fetch) as typeof fetch)("https://api.openai.com/v1/audio/speech", {
          method: "POST",
          headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
          body: JSON.stringify({ model: svc.env.VOZ_MODELO ?? "gpt-4o-mini-tts", voice: svc.env.VOZ_JARVIS ?? "onyx", input: texto, response_format: "mp3", instructions: "Fale em português do Brasil, com sotaque natural brasileiro. Tom de sócio experiente: calmo, direto e caloroso, ritmo de conversa, sem teatralidade." }),
        });
        if (!r.ok) return out(502, { error: `A voz neural falhou (${r.status}): uso a voz do navegador.` });
        brain.setPolicy("voz_uso", { dia: hoje, n: n + 1 });
        return new Response(r.body, { status: 200, headers: { "content-type": "audio/mpeg", "cache-control": "no-store", ...cors } });
      }
      if (url.pathname === "/api/integrations/check") {
        await svc.checkIntegrations?.();
        return out(200, snapshot());
      }
      return out(404, { error: "não encontrado" });
    } catch (e) {
      if (e instanceof BrainError) return json(e.code === "not_found" ? 404 : 409, { error: e.message, code: e.code });
      console.error(e);
      return json(500, { error: "erro interno" });
    }
  };
}
