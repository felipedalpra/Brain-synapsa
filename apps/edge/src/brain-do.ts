import { DurableObject } from "cloudflare:workers";
import { Brain, avancar as prospAvancar, gerarRascunhos, gerarAutonomos, rodarRotina, sincronizarGsc, sincronizarGa, instinctSincronizar, aplicarRetencao, sincronizarMercado, gerarLeitura, sincronizarPacientes, enviarRelatorioSemanal, rotinaLeadsQuentes, atualizarDados, estadoFrescor, publicarDevidos, retomarReels, limparVideos, atualizarRelatorios, midiaRotina, LoginLimiter, armazemUsuarios, Runner, SCHEMA, complianceReviewer, createAuth, createHandler, integrationsView, llmChat, llmConfig, makeThinker, ruleChat, runChecks, seedKnownFacts } from "@brain/core";
import { doDb } from "./do-db";

export interface Env {
  BRAIN: DurableObjectNamespace<BrainDO>;
  ASSETS: Fetcher;
  [k: string]: unknown;
}

const strings = (env: Record<string, unknown>): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === "string"));

/** O Brain inteiro vive aqui: um Durable Object com SQLite. Uma instância só ("brain"), então não há concorrência entre dois escritores. */
export class BrainDO extends DurableObject<Env> {
  private brain: Brain;
  private runner: Runner;
  private handle: ReturnType<typeof createHandler>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const e = strings(env as Record<string, unknown>);
    const brain = new Brain(doDb(ctx.storage as never, SCHEMA));
    brain.reviewer = complianceReviewer;
    const jarvisCfg = llmConfig(e, "jarvis");
    const agentCfg = llmConfig(e, "agent");
    brain.llm = jarvisCfg !== null;
    this.runner = new Runner(brain, e, agentCfg ? makeThinker(agentCfg) : undefined);
    seedKnownFacts(brain);
    // Trabalho novo ou mudança: garante um alarme para recuperar o que o reinício interromper.
    brain.on("queued", () => void this.arm(60_000));
    brain.on("prospeccao", () => void this.arm(20_000));
    // Dados sempre frescos: a cada acordada o Brain confere o que venceu e agenda o alarme que atualiza.
    void this.arm(estadoFrescor(brain, e).haAtraso ? 2_000 : 60_000);

    const integrations = () => integrationsView(brain.db, e, brain.clock());
    const rules = ruleChat(brain, integrations);
    const auth = createAuth(e, new LoginLimiter(), Date.now, armazemUsuarios(brain));
    this.brain = brain;
    this.handle = createHandler({
      brain,
      env: e,
      authorize: auth.authorize,
      chat: jarvisCfg ? llmChat(brain, integrations, jarvisCfg, rules, fetch, e) : rules,
      checkIntegrations: async () => void (await runChecks(brain.db, e, brain.clock())),
    });
  }

  private async arm(ms: number) {
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > Date.now() + ms) await this.ctx.storage.setAlarm(Date.now() + ms);
  }

  async fetch(req: Request): Promise<Response> {
    // Alguém abriu a Central e há fonte vencida: atualiza já, em segundo plano, sem botão.
    if (req.method === "GET" && estadoFrescor(this.brain, strings(this.env as Record<string, unknown>)).haAtraso) void this.arm(1_500);
    return (await this.handle(req)) ?? new Response(JSON.stringify({ error: "não encontrado" }), { status: 404, headers: { "content-type": "application/json" } });
  }

  /** Cron das 7h (Brasília) e alarmes: recupera o que ficou pendurado e roda a rotina do dia se for a hora. */
  async daily(): Promise<{ failed: number; resumed: number; started: boolean }> {
    const rec = this.runner.recover();
    try { gerarRascunhos(this.brain); } catch { /* follow-ups vencidos viram rascunho; erro aqui não pode parar a rotina */ }
    try { gerarAutonomos(this.brain); } catch { /* autônomos: follow-ups vencidos viram rascunho */ }
    // A publicação do Instagram não roda aqui: tem cron próprio às 13h de Brasília (publicar()).
    try { limparVideos(this.brain); } catch { /* arquivo de reel já publicado ou rejeitado: a limpeza tenta de novo amanhã */ }
    // Search Console: uma vez por dia (o próprio sincronizarGsc ignora se já rodou hoje); erro aqui não para a rotina.
    try { await sincronizarGsc(this.brain, strings(this.env as Record<string, unknown>)); } catch { /* aparece como último erro no painel de SEO */ }
    // Placar do Instinct (planilha do Google): lê todo dia; erro fica guardado no painel de prospecção.
    try { await instinctSincronizar(this.brain, strings(this.env as Record<string, unknown>)); } catch { /* aparece no painel do Instinct */ }
    try { await sincronizarGa(this.brain, strings(this.env as Record<string, unknown>)); } catch { /* aparece como último erro do GA4 */ }
    // Radar do mercado (autocomplete do Google, uma vez por semana) e a leitura do dia, depois de todas as sincronizações acima.
    // DESATIVADO por enquanto (a pedido): radar do mercado e Leitura do dia seguem disponíveis pelos botões da Central, mas não rodam sozinhos.
    // try { await sincronizarMercado(this.brain); } catch { /* o aviso aparece no painel de SEO */ }
    // try { await gerarLeitura(this.brain, strings(this.env as Record<string, unknown>)); } catch { /* o erro aparece ao atualizar pela Central */ }
    // LinkedIn: DESATIVADO (a pedido). O código do LinkedIn segue no Brain, sem rodar sozinho e sem aba na Central; para religar, volte esta linha e o item de menu.
    // try { await liRotina(this.brain, strings(this.env as Record<string, unknown>)); } catch { /* o erro aparece ao gerar pela Central */ }
    // Meta e Instagram: uma leitura por dia para a análise de Anúncios e Instagram sempre ter dado fresco.
    try { await midiaRotina(this.brain, strings(this.env as Record<string, unknown>)); } catch { /* o aviso aparece ao atualizar pela Central */ }
    try { atualizarRelatorios(this.brain.db, this.brain.clock()); } catch { /* relatórios financeiros: a próxima rotina tenta de novo */ }
    try { aplicarRetencao(this.brain); } catch { /* retenção LGPD: erro aqui não para a rotina */ }
    const started = this.runner.tick();
    await this.runner.idle();
    return { ...rec, started };
  }

  /** Segunda, 14h (Brasília), em execução própria (o Workers limita as chamadas externas por execução): tendências de busca por terapia e relatório semanal por e-mail. */
  /** Todo dia às 13h (Brasília): publica o post do Instagram aprovado e com horário vencido (e aprova sozinho, se o automático estiver ligado). */
  async publicar(): Promise<string | null> {
    if (this.brain.killed()) return null;
    try { return await publicarDevidos(this.brain, strings(this.env as Record<string, unknown>)); } catch (e) { return e instanceof Error ? e.message : String(e); }
  }

  async semanal(): Promise<string> {
    const env = strings(this.env as Record<string, unknown>);
    try { await sincronizarPacientes(this.brain); } catch { /* o relatório sai mesmo sem as tendências */ }
    try { return await enviarRelatorioSemanal(this.brain, env); } catch (e) { return e instanceof Error ? e.message : String(e); }
  }

  /** Dias úteis, 10h (Brasília): começa a busca do dia. Ler sites, CRM e rascunhos encadeiam sozinhos quando cada etapa termina. */
  async rotina(): Promise<string> {
    const env = strings(this.env as Record<string, unknown>);
    const msg = await rodarRotina(this.brain, env);
    try { await rotinaLeadsQuentes(this.brain, env); } catch { /* o aviso de lead quente nunca derruba a rotina */ }
    await this.arm(20_000);
    return msg;
  }

  async alarm(): Promise<void> {
    const env = strings(this.env as Record<string, unknown>);
    const busy = this.brain.db.prepare("select count(*) as n from agent_runs where status in ('queued','running')").get() as { n: number };
    const rod = this.brain.db.prepare("select count(*) as n from prospect_runs where status = 'rodando'").get() as { n: number };
    if (busy.n > 0 || rod.n > 0) {
      // Só recupera e avança a fila. A rotina diária (sincronizações, publicação, relatórios) roda pelo cron, não a cada alarme.
      this.runner.recover();
      this.runner.tick();
      await this.runner.idle();
      if (busy.n > 0) await this.arm(60_000);
      // Rodadas do Apify em andamento: confere e processa o que terminou.
      if (rod.n > 0) {
        const r = await prospAvancar(this.brain, env).catch(() => null);
        if (!r || r.pendentes > 0) await this.arm(30_000);
      }
    }
    // Reel que o Instagram ainda estava processando: termina agora, sem esperar a rotina seguinte.
    if (await retomarReels(this.brain, env).catch(() => false)) await this.arm(30_000);
    // Atualização das fontes (uma por alarme, para respeitar o limite de chamadas externas) e próximo alarme.
    const d = await atualizarDados(this.brain, busy.n > 0 || rod.n > 0 ? {} : env).catch(() => ({ rodou: null, proxima: 60_000 }));
    await this.arm(d.rodou ? 3_000 : Math.min(d.proxima, 120 * 60_000));
  }
}
