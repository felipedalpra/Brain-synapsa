// Aquisição e unit economics: cada campanha/evento com o seu gasto e os clientes que trouxe.
// Dá CAC, ROI, LTV e payback por campanha e no geral, mais burn, runway e churn. Tudo de fatos lançados; nada aqui move dinheiro.
import { BrainError, brtDay, type Brain } from "./brain";
import { finPainel, ignorado, subsDe } from "./fin";
import { faturasStripe } from "./fin-stripe";
import { isActive } from "./mrr";
import { row, rows, run } from "./sql";

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const DIA = 86_400_000;
/** Abaixo disso a conta é anedota, não indicador. */
export const AMOSTRA_MINIMA = 5;
export const CANAIS = ["webinar", "anúncio", "indicação", "evento", "conteúdo orgânico", "outbound", "parceria", "outro"];

const mesDe = (d: string) => d.slice(0, 7);
/** Quantos meses de cobrança já passaram do mês de início até o mês de hoje, contando os dois. */
const mesesReais = (inicio: string, hoje: string) => Math.max(0, Math.round(((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${inicio.slice(0, 10)}T12:00:00Z`)) / 86400000 / 30.4375) * 10) / 10);
const mesesDesde = (inicio: string, hoje: string) => (Number(hoje.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 + (Number(hoje.slice(5, 7)) - Number(inicio.slice(5, 7))) + 1;
const dia = (v: unknown, nome: string): string => {
  const s = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T12:00:00Z`))) throw new BrainError("invalid", `${nome}: use uma data válida (AAAA-MM-DD).`);
  return s;
};
const texto = (v: unknown, nome: string, max = 120): string => {
  const s = String(v ?? "").trim().slice(0, max);
  if (!s) throw new BrainError("invalid", `Falta ${nome}.`);
  return s;
};

export interface CampanhaIn { id?: number; nome: unknown; canal: unknown; data: unknown; gasto: unknown; obs?: unknown }

export function salvarCampanha(brain: Brain, c: CampanhaIn): number {
  const nome = texto(c.nome, "o nome da campanha");
  const canal = texto(c.canal, "o canal", 40);
  const data = dia(c.data, "Data");
  const gasto = Number(c.gasto);
  if (!Number.isFinite(gasto) || gasto < 0 || gasto > 10_000_000) throw new BrainError("invalid", "O gasto precisa ser um valor de 0 para cima.");
  const obs = c.obs ? String(c.obs).trim().slice(0, 400) : null;
  if (c.id !== undefined && c.id !== null) {
    const id = Number(c.id);
    if (!row(brain.db, "select id from fin_campanhas where id = ?", id)) throw new BrainError("not_found", "Campanha não encontrada.");
    run(brain.db, "update fin_campanhas set nome = ?, canal = ?, data = ?, gasto = ?, obs = ? where id = ?", nome, canal, data, gasto, obs, id);
    brain.audit("voce", "fin_campanha_editada", nome);
    return id;
  }
  run(brain.db, "insert into fin_campanhas (nome, canal, data, gasto, obs, criado_em) values (?, ?, ?, ?, ?, ?)", nome, canal, data, gasto, obs, brain.clock());
  const id = row<{ id: number }>(brain.db, "select max(id) as id from fin_campanhas")!.id;
  brain.audit("voce", "fin_campanha_criada", nome);
  return id;
}

export function removerCampanha(brain: Brain, id: number): void {
  const c = row<{ nome: string }>(brain.db, "select nome from fin_campanhas where id = ?", id);
  if (!c) throw new BrainError("not_found", "Campanha não encontrada.");
  run(brain.db, "delete from fin_origem where campanha_id = ?", id);
  run(brain.db, "delete from fin_campanhas where id = ?", id);
  brain.audit("voce", "fin_campanha_removida", c.nome);
}

/** Liga (ou desliga, com campanhaId nulo) uma assinatura à campanha que a trouxe. */
export function vincular(brain: Brain, v: { assinatura: unknown; campanhaId: unknown; padrao?: unknown; inicio?: unknown }): void {
  const chave = texto(v.assinatura, "a assinatura", 200);
  if (v.campanhaId === null || v.campanhaId === undefined || v.campanhaId === "") {
    run(brain.db, "delete from fin_origem where assinatura = ?", chave);
    brain.audit("voce", "fin_origem_removida", chave);
    return;
  }
  const sub = subsDe(brain.db).find((s) => `${s.source}:${s.external_id}` === chave);
  if (!sub) throw new BrainError("not_found", "Assinatura não encontrada.");
  const camp = row<{ id: number; data: string; nome: string }>(brain.db, "select id, data, nome from fin_campanhas where id = ?", Number(v.campanhaId));
  if (!camp) throw new BrainError("not_found", "Campanha não encontrada.");
  const padrao = texto(v.padrao ?? String(sub.label ?? "").split(/\s+/)[0], "o trecho do nome nos pagamentos", 60);
  const inicio = v.inicio ? dia(v.inicio, "Início") : camp.data;
  run(brain.db, "insert or replace into fin_origem (assinatura, campanha_id, padrao, inicio) values (?, ?, ?, ?)", chave, camp.id, padrao, inicio);
  brain.audit("voce", "fin_origem_ligada", `${sub.label ?? chave} → ${camp.nome}`);
}

const tem = (desc: string, padrao: string) => desc.toLowerCase().includes(padrao.toLowerCase());

export function aquisicaoPainel(brain: Brain) {
  const db = brain.db;
  const agora = brain.clock();
  const hoje = brtDay(agora);
  const fin = finPainel(db, agora);
  const subs = subsDe(db);
  const ativas = subs.filter(isActive);
  const ext = rows<{ id: number; data: string; descricao: string; valor: number; categoria: string | null }>(db, "select id, data, descricao, valor, categoria from fin_extrato where valor > 0 order by data, id").filter((e) => !ignorado(e));
  const faturas = faturasStripe(db);

  // ---- Churn: cancelamentos dos últimos 90 dias sobre a base de então; sem cancelamento registrado, vale a premissa ----
  const corte = agora - 90 * DIA;
  const fora = new Set((row<{ valor: string }>(db, "select valor from fin_config where chave = 'churn_ignorar'")?.valor ?? "").split(",").map((x) => x.trim()).filter(Boolean));
  const cancelados = rows<{ source: string; external_id: string; status: string; updated_at: number }>(db, "select source, external_id, status, updated_at from subscriptions").filter((s) => !isActive({ status: s.status } as never) && s.updated_at >= corte && !fora.has(`${s.source}:${s.external_id}`)).length;
  const baseInicial = ativas.length + cancelados;
  const churnMedido = baseInicial > 0 && cancelados > 0 ? r1(((cancelados / baseInicial) / 3) * 1000) / 10 : 0;
  const churnPremissa = fin.premissas.churn;
  const churnUsado = churnMedido > 0 ? churnMedido / 100 : churnPremissa;

  // ---- Histórico: nenhum cliente vive mais que a própria base. O LTV não projeta vida além disso ----
  const configInicio = row<{ valor: string }>(db, "select valor from fin_config where chave = 'primeira_assinatura'")?.valor;
  const primeiroMrr = row<{ d: string | null }>(db, "select min(day) as d from mrr_daily where mrr_brl > 0")?.d ?? null;
  const primeiraFatura = faturas.map((f) => f.data).sort()[0] ?? null;
  const valido = (x: string | null | undefined): x is string => !!x && /^\d{4}-\d{2}-\d{2}/.test(x);
  const inicioBase = valido(configInicio) ? configInicio.slice(0, 10) : ([primeiroMrr, primeiraFatura].filter(valido).map((x) => x.slice(0, 10)).sort()[0] ?? null);
  const historicoMeses = inicioBase ? mesesReais(inicioBase, hoje) : null;
  const vidaFormula = churnUsado > 0 ? 1 / churnUsado : null;
  const vidaUsada = vidaFormula !== null ? (historicoMeses !== null ? Math.min(vidaFormula, historicoMeses) : vidaFormula) : historicoMeses;
  const ltvDe = (ticket: number | null, vida: number | null) => (ticket !== null && vida !== null ? r2(ticket * vida) : null);

  // ---- Campanhas e clientes ligados ----
  const campanhas = rows<{ id: number; nome: string; canal: string; data: string; gasto: number; obs: string | null }>(db, "select id, nome, canal, data, gasto, obs from fin_campanhas order by data desc, id desc");
  const vinc = rows<{ assinatura: string; campanha_id: number; padrao: string; inicio: string }>(db, "select assinatura, campanha_id, padrao, inicio from fin_origem");
  const ticketGeral = ativas.length ? r2(ativas.reduce((t, s) => t + s.effective_price_brl, 0) / ativas.length) : null;

  const clienteDe = (v: (typeof vinc)[number]) => {
    const sub = subs.find((s) => `${s.source}:${s.external_id}` === v.assinatura);
    const pagamentos = [
      ...ext.filter((e) => e.data >= v.inicio && tem(e.descricao, v.padrao) && !/stripe/i.test(e.descricao)).map((e) => ({ data: e.data, valor: e.valor, origem: "Extrato Inter", descricao: e.descricao })),
      ...faturas.filter((f) => f.data >= v.inicio && tem(f.nome, v.padrao)).map((f) => ({ data: f.data, valor: f.valor, origem: "Stripe", descricao: f.nome })),
    ].sort((a, b) => (a.data < b.data ? -1 : 1));
    const receita = r2(pagamentos.reduce((t, p) => t + p.valor, 0));
    const ticket = sub ? sub.effective_price_brl : null;
    const ativa = sub ? isActive(sub) : false;
    return {
      assinatura: v.assinatura, nome: sub?.label ?? v.assinatura, ativa, ticket, padrao: v.padrao, inicio: v.inicio,
      mesesDesdeInicio: mesesDesde(v.inicio, hoje), pagamentos, receitaRealizada: receita,
      ltvProjetado: ltvDe(ticket, vidaUsada),
    };
  };

  const porCampanha = campanhas.map((c) => {
    const clientes = vinc.filter((v) => v.campanha_id === c.id).map(clienteDe);
    const receita = r2(clientes.reduce((t, x) => t + x.receitaRealizada, 0));
    const mrrGerado = r2(clientes.filter((x) => x.ativa).reduce((t, x) => t + (x.ticket ?? 0), 0));
    const n = clientes.length;
    const cac = n > 0 ? r2(c.gasto / n) : null;
    const ticket = n > 0 ? r2(clientes.reduce((t, x) => t + (x.ticket ?? 0), 0) / n) : null;
    const ltvProj = ltvDe(ticket, vidaUsada);
    return {
      ...c, clientes: n, clientesAtivos: clientes.filter((x) => x.ativa).length, mrrGerado, receitaRealizada: receita,
      cac, resultado: r2(receita - c.gasto),
      roiPct: c.gasto > 0 ? r1(((receita - c.gasto) / c.gasto) * 100) : null,
      roiProjetadoPct: c.gasto > 0 && ltvProj !== null && n > 0 ? r1((((ltvProj * n) - c.gasto) / c.gasto) * 100) : null,
      paybackMeses: cac !== null && ticket ? r1(cac / ticket) : null,
      ltvProjetadoPorCliente: ltvProj,
      amostraPequena: n < AMOSTRA_MINIMA,
      lista: clientes,
    };
  });

  const gastoTotal = r2(porCampanha.reduce((t, c) => t + c.gasto, 0));
  const clientesLigados = porCampanha.reduce((t, c) => t + c.clientes, 0);
  const receitaLigada = r2(porCampanha.reduce((t, c) => t + c.receitaRealizada, 0));
  const cacGeral = clientesLigados > 0 && gastoTotal > 0 ? r2(gastoTotal / clientesLigados) : null;
  const ltvGeral = ltvDe(ticketGeral, vidaUsada);
  const ltvFormula = ltvDe(ticketGeral, vidaFormula);
  const ltvRealizado = clientesLigados > 0 ? r2(receitaLigada / clientesLigados) : null;

  // ---- Burn, runway e ponto de equilíbrio (caixa dos 3 últimos meses fechados) ----
  const fechados = fin.serie.slice(-4, -1).filter((m) => m.entradas > 0 || m.saidas > 0);
  const media = (f: (m: { entradas: number; saidas: number }) => number) => (fechados.length ? r2(fechados.reduce((t, m) => t + f(m), 0) / fechados.length) : null);
  const burnBruto = media((m) => m.saidas);
  const entradaMedia = media((m) => m.entradas);
  const burnLiquido = burnBruto !== null && entradaMedia !== null ? r2(burnBruto - entradaMedia) : null;
  const saldo = fin.kpis.saldoInter;
  const runway = burnLiquido !== null && burnLiquido > 0 ? r1(saldo / burnLiquido) : null;
  const custoMensal = fin.premissas.custoMensal ?? fin.premissas.custoMensalAuto;
  const aliquota = fin.config.aliquotaImpostos;
  const mrrEquilibrio = custoMensal > 0 ? r2(custoMensal / (1 - aliquota)) : null;

  const notas: string[] = [];
  if (churnMedido === 0) notas.push(`Nenhum cancelamento nos últimos 90 dias: o LTV usa o churn das premissas (${r1(churnPremissa * 100)}% ao mês), não um churn medido.`);
  else notas.push(`Churn medido: ${cancelados} cancelamento(s) em 90 dias sobre ${baseInicial} assinatura(s), ${r1(churnMedido)}% ao mês${fora.size ? ` (sem ${fora.size} assinatura(s) de teste ou reembolsada(s))` : ""}.`);
  if (clientesLigados && clientesLigados < AMOSTRA_MINIMA) notas.push(`Só ${clientesLigados} cliente(s) ligado(s) a campanhas: CAC, ROI e LTV por campanha ainda são anedota. Contam como indicador a partir de ${AMOSTRA_MINIMA} clientes por campanha.`);
  if (!campanhas.length) notas.push("Cadastre uma campanha (webinar, anúncio, evento) e ligue os clientes que vieram dela para calcular CAC e ROI.");
  if (historicoMeses !== null && vidaFormula !== null && vidaFormula > historicoMeses) notas.push(`LTV com teto: o churn sugere vida média de ${r1(vidaFormula)} meses, mas a base tem só ${historicoMeses} meses de histórico (desde ${inicioBase}). O LTV usa ${historicoMeses} meses; o valor pela fórmula (ticket ÷ churn) fica como referência e só vale com cliente que tenha esse tempo de casa.`);
  notas.push("O gasto da campanha é informado aqui e não é lançado no caixa, para não contar duas vezes. Se ele já passou pelo extrato, ele já está na despesa de Marketing e Vendas.");
  notas.push("Receita realizada = pagamentos do cliente no extrato do Inter e no Stripe desde o início, achados pelo trecho do nome informado.");
  if (burnLiquido !== null && burnLiquido <= 0) notas.push("O caixa dos últimos meses fechados é positivo: não há burn líquido, então não há runway a calcular.");

  return {
    hoje,
    campanhas: porCampanha,
    canais: CANAIS,
    semVinculo: ativas.filter((s) => !vinc.some((v) => v.assinatura === `${s.source}:${s.external_id}`)).map((s) => ({ assinatura: `${s.source}:${s.external_id}`, nome: s.label ?? s.external_id, ticket: s.effective_price_brl })),
    geral: {
      gastoTotal, clientesLigados, receitaLigada, cacGeral,
      roiGeralPct: gastoTotal > 0 ? r1(((receitaLigada - gastoTotal) / gastoTotal) * 100) : null,
      ltvPorCliente: ltvGeral, ltvFormula, ltvRealizado, vidaUsadaMeses: vidaUsada !== null ? r1(vidaUsada) : null, historicoMeses, tetoAplicado: vidaFormula !== null && historicoMeses !== null && vidaFormula > historicoMeses,
      ltvCac: ltvGeral !== null && cacGeral ? r1(ltvGeral / cacGeral) : null,
      paybackMeses: cacGeral !== null && ticketGeral ? r1(cacGeral / ticketGeral) : null,
      amostraPequena: clientesLigados < AMOSTRA_MINIMA,
    },
    saude: {
      mrr: fin.kpis.mrr, arr: r2(fin.kpis.mrr * 12), clientesAtivos: ativas.length, ticketMedio: ticketGeral,
      churnMensalPct: r1(churnUsado * 100), churnMedido: churnMedido > 0, cancelados90d: cancelados,
      ltv: ltvGeral, ltvFormula, vidaMediaMeses: vidaFormula !== null ? r1(vidaFormula) : null, vidaUsadaMeses: vidaUsada !== null ? r1(vidaUsada) : null, historicoMeses, inicioBase,
      burnBruto, burnLiquido, runwayMeses: runway, saldoInter: saldo,
      mrrEquilibrio, faltaParaEquilibrio: mrrEquilibrio !== null ? r2(Math.max(0, mrrEquilibrio - fin.kpis.mrr)) : null,
      mesesConsiderados: fechados.length,
    },
    notas,
  };
}

/** Fixa o dia em que a base de clientes começou (limita a vida considerada no LTV). Vazio volta ao automático. */
export function definirInicioBase(brain: Brain, inicio: unknown): void {
  if (inicio === null || inicio === undefined || inicio === "") { run(brain.db, "delete from fin_config where chave = 'primeira_assinatura'"); brain.audit("voce", "fin_inicio_base", "automático"); return; }
  const d = dia(inicio, "Início da base");
  run(brain.db, "insert into fin_config (chave, valor) values ('primeira_assinatura', ?) on conflict(chave) do update set valor = excluded.valor", d);
  brain.audit("voce", "fin_inicio_base", d);
}

/** Assinaturas que não contam no churn (cancelou logo e foi reembolsado). Lista vazia limpa. */
export function definirChurnIgnorar(brain: Brain, assinaturas: unknown): void {
  const lista = Array.isArray(assinaturas) ? assinaturas.map((x) => texto(x, "a assinatura", 200)) : [];
  if (!lista.length) { run(brain.db, "delete from fin_config where chave = 'churn_ignorar'"); brain.audit("voce", "fin_churn_ignorar", "nenhuma"); return; }
  run(brain.db, "insert into fin_config (chave, valor) values ('churn_ignorar', ?) on conflict(chave) do update set valor = excluded.valor", lista.join(","));
  brain.audit("voce", "fin_churn_ignorar", lista.join(","));
}
