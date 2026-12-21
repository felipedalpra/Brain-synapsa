// @ts-nocheck
// Gerado a partir do build de produção de 12/11/2026 (conversor mecânico). Nomes locais ainda minificados; ajuste ao mexer na tela.

export async function chamar(e, a, t = 2e4) {
  const r = new AbortController(),
    o = setTimeout(() => r.abort(), t);
  try {
    const s = await fetch(e, {
        ...a,
        signal: r.signal,
        headers: {
          "content-type": "application/json",
        },
      }),
      i = await s.json().catch(() => ({}));
    if (s.status === 401) throw (location.reload(), new Error("Fa\xE7a login."));
    if (!s.ok) throw new Error(i.error ?? `Erro ${s.status}`);
    return i;
  } finally {
    clearTimeout(o);
  }
}
export const post = (e, a = {}, t = 2e4) =>
  chamar(
    e,
    {
      method: "POST",
      body: JSON.stringify(a),
    },
    t,
  );
export const api = {
  async probe() {
    try {
      const e = await chamar("/api/health", void 0, 3e3);
      return e.ok === true && e.server === "brain-server"
        ? {
            sse: e.sse === true,
          }
        : null;
    } catch {
      return null;
    }
  },
  state: () => chamar("/api/state"),
  decide: (e, a, t = false) =>
    post(`/api/proposals/${encodeURIComponent(e)}/decide`, {
      to: a,
      enviar: t,
    }),
  send: (e) => post(`/api/proposals/${encodeURIComponent(e)}/send`, {}),
  action: (e) =>
    post("/api/actions", {
      action: e,
    }),
  chat: (e, voz = false) =>
    post("/api/chat", {
      text: e,
      voz,
    }, 6e4),
  checkIntegrations: () => post("/api/integrations/check"),
  dashboard: () => chamar("/api/dashboard"),
  refreshData: (b = {}) => post("/api/refresh-data", b, 18e4),
  midia: (de, ate) => chamar(`/api/midia?de=${de}&ate=${ate}`, void 0, 3e4),
  midiaPremissas: (b) => post("/api/midia/premissas", b),
  crmPainel: (e = false) => chamar(`/api/crm/painel${e ? "?atualizar=1" : ""}`, void 0, 45e3),
  prospeccao: () => chamar("/api/prospeccao"),
  prospeccaoDescoberta: (e, a) =>
    post("/api/prospeccao/descoberta", {
      regiao: e,
      maximo: a,
    }),
  prospeccaoEnriquecer: () => post("/api/prospeccao/enriquecer", {}),
  prospeccaoAuto: (e) => post("/api/prospeccao/auto", e),
  prospeccaoEmailsGerar: () => post("/api/prospeccao/emails/gerar", {}),
  prospeccaoEmailsEnviar: (e) =>
    post(
      "/api/prospeccao/emails/enviar",
      {
        ids: e,
      },
      9e4,
    ),
  lgpdEsquecer: (prospectId) => post("/api/lgpd/esquecer", { prospectId, confirmar: true }),
  prospeccaoContato: (e, a) =>
    post("/api/prospeccao/contato", {
      id: e,
      acao: a,
    }),
  seo: () => chamar("/api/seo"),
  mercado: () => chamar("/api/mercado"),
  mercadoSincronizar: () => post("/api/mercado/sincronizar", {}),
  pacientesSincronizar: () => post("/api/mercado/pacientes", {}),
  relatorioEnviar: () => post("/api/relatorio/semanal/enviar", {}),
  frescor: () => chamar("/api/frescor"),
  psicologos: () => chamar("/api/diretorio/psicologos"),
  psicologoLink: (slug, revogar = false) => post("/api/diretorio/psicologos/link", { slug, revogar }),
  leadsQuentesAvisar: () => post("/api/leads-quentes/avisar", {}),
  leitura: () => chamar("/api/leitura"),
  leituraGerar: () => post("/api/leitura/gerar", {}),
  me: () => chamar("/api/me"),
  usuarios: () => chamar("/api/usuarios"),
  usuarioAcao: (corpo) => post("/api/usuarios", corpo),
  minhaSenha: (atual, nova) => post("/api/minha-senha", { atual, nova }),
  sair: () => fetch("/api/logout", { method: "POST" }).then(() => location.reload()),
  planejamento: (semana) => chamar(`/api/planejamento${semana ? `?semana=${semana}` : ""}`),
  planejamentoAcao: (corpo) => post("/api/planejamento", corpo),
  reunioes: (tipo, busca) => chamar(`/api/reunioes?${new URLSearchParams({ ...(tipo ? { tipo } : {}), ...(busca ? { busca } : {}) })}`),
  reuniaoVer: (id) => chamar(`/api/reunioes/ver?id=${encodeURIComponent(id)}`),
  reunioesAcao: (corpo) => post("/api/reunioes", corpo),
  entregas: () => chamar("/api/entregas"),
  entregasAcao: (corpo) => post("/api/entregas", corpo),
  instagram: () => chamar("/api/instagram"),
  instagramAcao: (id, acao, corpo) => post(`/api/instagram/${encodeURIComponent(id)}/${acao}`, corpo ?? {}, 9e4),
  instagramAuto: (ligado) => post("/api/instagram/auto", { ligado }),
  instagramReel: (corpo) => post("/api/instagram/reel", corpo),
  /** Envia o arquivo de vídeo cru, com progresso (fetch não informa o quanto já subiu). */
  instagramVideo: (id, arquivo, progresso) =>
    new Promise((ok, falha) => {
      const x = new XMLHttpRequest();
      x.open("POST", `/api/instagram/${encodeURIComponent(id)}/video`);
      x.setRequestHeader("content-type", "video/mp4");
      x.upload.onprogress = (ev) => ev.lengthComputable && progresso?.(ev.loaded / ev.total);
      x.onload = () => {
        let j = {};
        try { j = JSON.parse(x.responseText); } catch {}
        if (x.status === 401) { location.reload(); return; }
        x.status >= 200 && x.status < 300 ? ok(j) : falha(new Error(j.error ?? `Erro ${x.status}`));
      };
      x.onerror = () => falha(new Error("A conexão caiu durante o envio. Tente de novo."));
      x.timeout = 20 * 60 * 1000;
      x.ontimeout = () => falha(new Error("O envio demorou demais. Tente com um vídeo menor."));
      x.send(arquivo);
    }),
  linkedin: () => chamar("/api/linkedin"),
  linkedinAcao: (id, acao, corpo) => post(`/api/linkedin/${encodeURIComponent(id)}/${acao}`, corpo ?? {}, 9e4),
  linkedinConectar: (alvo) => post("/api/linkedin/conectar", { alvo }),
  linkedinGerar: () => post("/api/linkedin/gerar", {}, 9e4),
  seoSincronizar: () => post("/api/seo/sincronizar", {}, 12e4),
  seoGa: (corpo) => post("/api/seo/ga", corpo),
  prospeccaoWhatsapp: (id, etapa, acao) => post("/api/prospeccao/whatsapp", { id, etapa, acao }),
  prospeccaoRotina: (e) => post("/api/prospeccao/rotina", e),
  instinct: () => chamar("/api/instinct"),
  instinctSincronizar: () => post("/api/prospeccao/instinct/sincronizar", {}, 12e4),
  instinctMover: (chave, status) => post("/api/prospeccao/instinct/mover", { chave, status }, 6e4),
  instinctPreparar: () => post("/api/prospeccao/instinct/preparar", {}),
  instinctConfig: (planilha) => post("/api/prospeccao/instinct/config", { planilha }),
  autonomos: () => chamar("/api/autonomos"),
  autonomosAtivar: (ativo) => post("/api/prospeccao/autonomos/ativar", { ativo }),
  autonomosGerar: () => post("/api/prospeccao/autonomos/gerar", {}),
  autonomosBuscar: (regiao, maximo) => post("/api/prospeccao/descoberta", { regiao, maximo, tipo: "autonomo" }),
  prospeccaoRotinaRodar: () => post("/api/prospeccao/rotina/rodar", {}),
  prospeccaoAvancar: () => post("/api/prospeccao/avancar", {}),
  prospeccaoEnviarCrm: (e) =>
    post(
      "/api/prospeccao/enviar-crm",
      {
        ids: e,
      },
      9e4,
    ),
  prospeccaoDescartar: (e, a) =>
    post("/api/prospeccao/descartar", {
      id: e,
      descartar: a,
    }),
  financeiro: () => chamar("/api/financeiro"),
  mapa: () => chamar("/api/mapa"),
  mapaNo: (n) => post("/api/mapa/no", n),
  mapaPosicoes: (posicoes) => post("/api/mapa/posicoes", { posicoes }),
  mapaNoRemover: (id) => post("/api/mapa/no/remover", { id }),
  mapaLigacao: (l) => post("/api/mapa/ligacao", l),
  mapaLigacaoRemover: (id) => post("/api/mapa/ligacao/remover", { id }),
  finAquisicao: () => chamar("/api/financeiro/aquisicao"),
  finDreOficial: () => chamar("/api/financeiro/dre-oficial"),
  finFiscal: (corpo) => post("/api/financeiro/fiscal", corpo),
  finBalanco: () => chamar("/api/financeiro/balanco"),
  finRelatorios: () => chamar("/api/financeiro/relatorios"),
  finRelatorio: (id) => chamar(`/api/financeiro/relatorios/${id}`),
  finRelatoriosGerar: () => post("/api/financeiro/relatorios/gerar", {}),
  finRelatoriosAuto: (ativo) => post("/api/financeiro/relatorios/auto", { ativo }),
  finMargemModo: () => chamar("/api/financeiro/margem-modo"),
  estrategia27: () => chamar("/api/estrategia-2027"),
  estrategia27Salvar: (corpo) => post("/api/estrategia-2027", corpo),
  finPlano27: () => chamar("/api/financeiro/plano-2027"),
  finPlano27Salvar: (corpo) => post("/api/financeiro/plano-2027", corpo),
  finModoConfig: (corpo) => post("/api/financeiro/modo-config", corpo),
  finBalancoConfig: (corpo) => post("/api/financeiro/balanco-config", corpo),
  finFiscalRemover: (mes) => post("/api/financeiro/fiscal/remover", { mes }),
  finCampanha: (c) => post("/api/financeiro/campanha", c),
  finCampanhaRemover: (id) => post("/api/financeiro/campanha/remover", { id }),
  finOrigem: (o) => post("/api/financeiro/origem", o),
  finConta: (e) =>
    post("/api/financeiro/conta", {
      conta: e,
    }),
  finVenda: (e) =>
    post("/api/financeiro/venda", {
      venda: e,
    }),
  finPagar: (e, a, t) =>
    post("/api/financeiro/conta/pagar", {
      id: e,
      pagoEm: a,
      valor: t,
    }),
  finDesfazer: (e) =>
    post("/api/financeiro/conta/desfazer", {
      id: e,
    }),
  finRemover: (e) =>
    post("/api/financeiro/conta/remover", {
      id: e,
    }),
  finImportarExtrato: (e) =>
    post("/api/financeiro/importar-extrato", {
      texto: e,
    }),
  finCobranca: (e) =>
    post("/api/financeiro/cobranca", {
      cobranca: e,
    }),
  finCobrancaAtivar: (e, a) =>
    post("/api/financeiro/cobranca/ativar", {
      id: e,
      ativa: a,
    }),
  finCobrancaRemover: (e) =>
    post("/api/financeiro/cobranca/remover", {
      id: e,
    }),
  finLancamento: (e) =>
    post("/api/financeiro/lancamento", {
      lancamento: e,
    }),
  finLancamentoRemover: (e) =>
    post("/api/financeiro/lancamento/remover", {
      id: e,
    }),
  finPremissas: (e) =>
    post("/api/financeiro/premissas", {
      premissas: e,
    }),
  teamFeed: (e) => chamar(`/api/team-feed?team=${encodeURIComponent(e)}`),
};

export const finDetalhe = (linha, mes, base = "competencia") => chamar(`/api/financeiro/detalhe?linha=${encodeURIComponent(linha)}&mes=${encodeURIComponent(mes)}&base=${base}`);
