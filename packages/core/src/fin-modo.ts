// Margem por modo (produto): Autônomo e Clínica. Receita e custo diretos vão para o modo de quem os gerou;
// o que é de todos (ferramentas, pessoal, contador...) é rateado pela participação do modo na receita.
// É visão gerencial de contribuição, não demonstração contábil.
import { BrainError } from "./brain";
import { dreOficial } from "./fin-dre-oficial";
import { categoria, finMovimentosCompetencia } from "./fin";
import { isActive } from "./mrr";
import { normalizaNome } from "./fin-teste";
import { row, rows, run, type Db } from "./sql";
import type { SubscriptionRow } from "./types";

export type Modo = "autonomo" | "clinica";
export const MODOS: { id: Modo; nome: string }[] = [{ id: "autonomo", nome: "Modo autônomo" }, { id: "clinica", nome: "Modo clínica" }];
const r2 = (n: number) => Math.round(n * 100) / 100 + 0;
const K_CLINICAS = "modo_clinicas";
const K_CUSTOS = "modo_custos";

export interface RegraCusto { padrao: string; modo: Modo }

const lerLista = (db: Db, chave: string): string[] =>
  (row<{ valor: string }>(db, "select valor from fin_config where chave = ?", chave)?.valor ?? "").split("|").map((x) => x.trim()).filter(Boolean);

export function modoConfig(db: Db): { clinicas: string[]; custos: RegraCusto[] } {
  let custos: RegraCusto[] = [];
  try {
    const v = JSON.parse(row<{ valor: string }>(db, "select valor from fin_config where chave = ?", K_CUSTOS)?.valor ?? "[]");
    if (Array.isArray(v)) custos = v.filter((x) => x && typeof x.padrao === "string" && (x.modo === "autonomo" || x.modo === "clinica"));
  } catch { /* config corrompida vira lista vazia */ }
  return { clinicas: lerLista(db, K_CLINICAS), custos };
}

/** Nomes (ou trechos) de clientes que são clínicas, e regras para atribuir custos diretos a um modo. */
export function salvarModoConfig(db: Db, body: { clinicas?: unknown; custos?: unknown }): ReturnType<typeof modoConfig> {
  if (body.clinicas !== undefined) {
    if (!Array.isArray(body.clinicas)) throw new BrainError("invalid", "clinicas precisa ser uma lista de nomes.");
    const l = [...new Set(body.clinicas.map((x) => String(x).replace(/\|/g, " ").trim()).filter(Boolean))].slice(0, 100);
    if (!l.length) run(db, "delete from fin_config where chave = ?", K_CLINICAS);
    else run(db, "insert into fin_config (chave, valor) values (?, ?) on conflict(chave) do update set valor = excluded.valor", K_CLINICAS, l.join("|"));
  }
  if (body.custos !== undefined) {
    if (!Array.isArray(body.custos)) throw new BrainError("invalid", "custos precisa ser uma lista de regras { padrao, modo }.");
    const regras: RegraCusto[] = [];
    for (const x of body.custos as { padrao?: unknown; modo?: unknown }[]) {
      const padrao = String(x?.padrao ?? "").trim();
      if (!padrao) continue;
      if (x.modo !== "autonomo" && x.modo !== "clinica") throw new BrainError("invalid", `Modo inválido na regra "${padrao}". Use autonomo ou clinica.`);
      regras.push({ padrao, modo: x.modo });
    }
    if (!regras.length) run(db, "delete from fin_config where chave = ?", K_CUSTOS);
    else run(db, "insert into fin_config (chave, valor) values (?, ?) on conflict(chave) do update set valor = excluded.valor", K_CUSTOS, JSON.stringify(regras.slice(0, 100)));
  }
  return modoConfig(db);
}

const contem = (texto: string, padrao: string) => { const p = normalizaNome(padrao); return p !== "" && normalizaNome(texto).includes(p); };

/** Setup/implantação só existe na clínica. O resto depende do nome do cliente; quem não está na lista de clínicas é autônomo. */
export function modoDaReceita(cfg: { clinicas: string[] }, desc: string, cat: string): Modo {
  if (cat === "Implementação/Setup") return "clinica";
  return cfg.clinicas.some((c) => contem(desc, c)) ? "clinica" : "autonomo";
}

export function modoDoCusto(cfg: { custos: RegraCusto[] }, desc: string): Modo | null {
  return cfg.custos.find((r) => contem(desc, r.padrao))?.modo ?? null;
}

export function mrrPorModo(db: Db): Record<Modo, { mrr: number; clientes: number }> {
  const cfg = modoConfig(db);
  const subs = rows<SubscriptionRow>(db, "select source, external_id, professional_id, label, list_price_brl, effective_price_brl, discount_ends_at, status from subscriptions");
  const out = { autonomo: { mrr: 0, clientes: 0 }, clinica: { mrr: 0, clientes: 0 } };
  for (const s of subs.filter(isActive)) {
    const m = modoDaReceita(cfg, s.label ?? "", "Recorrência (Mensalidade)");
    out[m].mrr = r2(out[m].mrr + s.effective_price_brl);
    out[m].clientes++;
  }
  return out;
}

export type LinhaModo = { label: string; tipo: "total" | "item" | "sub" | "pct"; valores: number[]; total: number };

export function margemPorModo(db: Db, agora: number) {
  const dre = dreOficial(db, agora);
  if (dre.vazio) return { vazio: true as const, aviso: dre.aviso };
  const cfg = modoConfig(db);
  const meses = dre.meses.map((m) => m.mes);
  const comp = finMovimentosCompetencia(db, agora);
  const despesas = comp.despesas;
  // Pix e boleto recebidos no Inter sem conta a receber lançada (ex.: o que vem de clínicas) também são receita do modo.
  // Repasses do Stripe ficam de fora: as faturas do Stripe já entram pelo valor cheio.
  const soltos = rows<{ id: number; data: string; descricao: string; valor: number; categoria: string | null }>(db, "select id, data, descricao, valor, categoria from fin_extrato where valor > 0 and conta_id is null and fonte <> 'avulso'")
    .filter((e) => (e.categoria ?? "").trim().toLowerCase() !== "ignorar" && !/stripe|domic[ií]lio cart/i.test(e.descricao))
    .map((e) => ({ data: e.data, valor: e.valor, cat: categoria(e.categoria, true), desc: e.descricao }));
  const entradas = [...comp.entradas, ...soltos];
  const tot = (v: number[]) => r2(v.reduce((s, x) => s + x, 0));
  const noMes = <T extends { data: string }>(l: T[], m: string) => l.filter((x) => x.data.slice(0, 7) === m);

  // Receita por modo, mês a mês (competência, como no resto do Financeiro). Setup é mostrado à parte dentro da clínica.
  const rec: Record<Modo, number[]> = { autonomo: [], clinica: [] };
  const setup: number[] = [];
  for (const m of meses) {
    const e = noMes(entradas, m);
    const por = (modo: Modo) => r2(e.filter((x) => modoDaReceita(cfg, x.desc, x.cat) === modo).reduce((s, x) => s + x.valor, 0));
    rec.autonomo.push(por("autonomo")); rec.clinica.push(por("clinica"));
    setup.push(r2(e.filter((x) => x.cat === "Implementação/Setup").reduce((s, x) => s + x.valor, 0)));
  }
  const recTotal = meses.map((_, i) => r2(rec.autonomo[i]! + rec.clinica[i]!));
  const parte = (modo: Modo) => meses.map((_, i) => (recTotal[i]! > 0 ? rec[modo][i]! / recTotal[i]! : 0));

  // Custos: o que tem regra vai direto para o modo. Impostos e taxas e financeiras ficam fora (DAS já é deduzido; tarifas entram no rateio).
  const dasTotal = dre.series.das;
  const diretos: Record<Modo, number[]> = { autonomo: meses.map(() => 0), clinica: meses.map(() => 0) };
  const compartilhado = meses.map(() => 0);
  const catalogo = new Map<string, { desc: string; cat: string; total: number; modo: Modo | null }>();
  meses.forEach((m, i) => {
    for (const d of noMes(despesas, m)) {
      if (d.cat === "Impostos e Taxas") continue;
      const modo = modoDoCusto(cfg, d.desc);
      if (modo) diretos[modo][i] = r2(diretos[modo][i]! + d.valor); else compartilhado[i] = r2(compartilhado[i]! + d.valor);
      const k = `${d.cat}|${normalizaNome(d.desc)}`;
      const a = catalogo.get(k) ?? { desc: d.desc, cat: d.cat, total: 0, modo };
      a.total = r2(a.total + d.valor);
      catalogo.set(k, a);
    }
  });
  // Juros do DAS atrasado não pertencem a um modo: entram no rateio.
  const juros = dre.series.juros;
  const rateavel = meses.map((_, i) => r2(compartilhado[i]! + juros[i]!));

  const bloco = (modo: Modo) => {
    const p = parte(modo);
    const das = meses.map((_, i) => r2(dasTotal[i]! * p[i]!));
    const liquida = meses.map((_, i) => r2(rec[modo][i]! - das[i]!));
    const direto = diretos[modo];
    const contrib = meses.map((_, i) => r2(liquida[i]! - direto[i]!));
    const rateio = meses.map((_, i) => r2(rateavel[i]! * p[i]!));
    const resultado = meses.map((_, i) => r2(contrib[i]! - rateio[i]!));
    const pct = (a: number[]): LinhaModo => ({ label: "", tipo: "pct", valores: a.map((x, i) => (rec[modo][i]! > 0 ? Math.round((x / rec[modo][i]!) * 1000) / 10 : 0)), total: tot(rec[modo]) > 0 ? Math.round((tot(a) / tot(rec[modo])) * 1000) / 10 : 0 });
    const L = (label: string, tipo: LinhaModo["tipo"], valores: number[]): LinhaModo => ({ label, tipo, valores, total: tot(valores) });
    const linhas: LinhaModo[] = [
      L("Receita bruta", "total", rec[modo]),
      ...(modo === "clinica" ? [L("Da qual implantação (setup)", "sub", setup)] : []),
      L("(-) DAS (rateado pela receita)", "item", das),
      L("Receita líquida", "total", liquida),
      L("(-) Custos diretos do modo", "item", direto),
      L("Margem de contribuição", "total", contrib),
      { ...pct(contrib), label: "Margem de contribuição (% da receita bruta)" },
      L("(-) Custos compartilhados rateados", "item", rateio),
      L("Resultado do modo", "total", resultado),
      { ...pct(resultado), label: "Resultado do modo (% da receita bruta)" },
    ];
    return { modo, nome: MODOS.find((x) => x.id === modo)!.nome, linhas, contrib, resultado, rateio, das, direto };
  };
  const a = bloco("autonomo");
  const c = bloco("clinica");
  const L = (label: string, tipo: LinhaModo["tipo"], valores: number[]): LinhaModo => ({ label, tipo, valores, total: tot(valores) });
  const totalContrib = meses.map((_, i) => r2(a.contrib[i]! + c.contrib[i]!));
  const totalResultado = meses.map((_, i) => r2(a.resultado[i]! + c.resultado[i]!));
  const pctT = (v: number[]): LinhaModo => ({ label: "", tipo: "pct", valores: v.map((x, i) => (recTotal[i]! > 0 ? Math.round((x / recTotal[i]!) * 1000) / 10 : 0)), total: tot(recTotal) > 0 ? Math.round((tot(v) / tot(recTotal)) * 1000) / 10 : 0 });
  const total: LinhaModo[] = [
    L("Receita bruta", "total", recTotal),
    L("Margem de contribuição", "total", totalContrib),
    { ...pctT(totalContrib), label: "Margem de contribuição (% da receita bruta)" },
    L("Resultado após rateio", "total", totalResultado),
    { ...pctT(totalResultado), label: "Resultado após rateio (% da receita bruta)" },
  ];
  const aviso = cfg.clinicas.length ? [] : ["Nenhuma clínica cadastrada: toda a receita está no modo autônomo. Informe os nomes das clínicas na configuração."];
  return {
    vazio: false as const,
    meses: dre.meses,
    modos: [a, c].map((x) => ({ modo: x.modo, nome: x.nome, linhas: x.linhas })),
    total,
    mrr: mrrPorModo(db),
    custos: [...catalogo.values()].sort((x, y) => y.total - x.total).slice(0, 40),
    config: cfg,
    referencia: { receitaDreContabil: dre.series.receita, receitaBrain: recTotal },
    notas: [
      ...aviso,
      "Margem de contribuição = receita líquida do DAS menos custos diretos do modo. Resultado do modo = contribuição menos a parte dos custos compartilhados, rateados pela participação na receita do mês.",
      "A receita aqui é a do Brain por cliente: contas a receber, faturas do Stripe e Pix ou boleto recebidos no Inter sem conta lançada. A DRE contábil usa a receita declarada no PGDAS-D, então os totais podem diferir. O DAS do mês é dividido pela mesma participação.",
      "Implantação (setup) conta sempre como clínica. Cliente cujo nome está na lista de clínicas é clínica; o resto é autônomo.",
      "Custo com regra (ex.: tarifa do Stripe no autônomo) vai direto ao modo. Sem regra, é compartilhado e rateado. Ajuste as regras na configuração.",
      "Tarifas e juros de DAS entram no rateio. Demonstração gerencial, não auditada.",
    ],
  };
}
