// Espaço de relatórios financeiros: cada relatório é guardado com data e versão, e gerado de novo sozinho quando os dados mudam
// (todo dia e ao lançar PGDAS-D, importar extrato ou mudar premissas). Só guarda uma versão nova se o conteúdo mudou.
import { brtDay } from "./brain";
import { balancoOficial } from "./fin-balanco";
import { dreOficial } from "./fin-dre-oficial";
import { margemPorModo } from "./fin-modo";
import { row, rows, run, type Db } from "./sql";

const r2 = (n: number) => Math.round(n * 100) / 100 + 0;
export const TIPOS = ["dre", "balanco", "balancete", "conciliacao", "margem"] as const;
export type TipoRelatorio = (typeof TIPOS)[number];
const TITULO: Record<TipoRelatorio, string> = { dre: "DRE contábil", balanco: "Balanço patrimonial", balancete: "Balancete de verificação", conciliacao: "Conciliação de receita (PGDAS-D × caixa)", margem: "Margem por modo (autônomo × clínica)" };
const GUARDAR = 40; // versões por tipo
const ALIQUOTA = 0.155;

export interface LinhaRel { label: string; tipo: "total" | "item" | "sub" | "pct" | "grupo"; valores: number[]; total?: number }
export interface Relatorio { titulo: string; meses: { mes: string; rotulo: string; status: string }[]; linhas: LinhaRel[]; notas: string[] }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

/** Receita declarada contra o que entrou no Inter, separando os repasses do Stripe. É a lista de trabalho do contador. */
function conciliacao(db: Db, agora: number): Relatorio | null {
  const dre = dreOficial(db, agora);
  if (dre.vazio) return null;
  const meses = dre.meses;
  const decl = dre.conciliacao.declarada;
  const ext = rows<{ data: string; valor: number; descricao: string }>(db, "select data, valor, descricao from fin_extrato where valor > 0");
  const fat = rows<{ data: string; valor: number }>(db, "select data, valor from fin_stripe_fatura");
  const por = <T extends { data: string }>(l: T[], m: string, f: (x: T) => number) => r2(l.filter((x) => x.data.slice(0, 7) === m).reduce((s, x) => s + f(x), 0));
  const eStripe = (d: string) => /stripe|domic[ií]lio cart/i.test(d);
  const stDecl = new Map(rows<{ mes: string; valor: number }>(db, "select mes, valor from fin_fiscal_stripe").map((x) => [x.mes, x.valor]));
  const declarada = meses.map((m, i) => decl[i] ?? 0);
  const entrou = meses.map((m) => por(ext, m.mes, (x) => x.valor));
  const stripe = meses.map((m) => por(ext, m.mes, (x) => (eStripe(x.descricao) ? x.valor : 0)));
  const pix = entrou.map((v, i) => r2(v - stripe[i]!));
  const declStripe = meses.map((m, i) => (decl[i] === null ? 0 : stDecl.get(m.mes) ?? 0));
  const declSemStripe = declarada.map((v, i) => r2(v - declStripe[i]!));
  const difPix = meses.map((m, i) => (decl[i] === null ? 0 : r2(declSemStripe[i]! - pix[i]!)));
  const cheio = meses.map((m) => por(fat, m.mes, (x) => x.valor));
  const stripeNaoDecl = meses.map((m, i) => (decl[i] === null ? 0 : r2(cheio[i]! - declStripe[i]!)));
  const pixNaoDecl = difPix.map((v) => (v < 0 ? r2(-v) : 0));
  const das = meses.map((m, i) => r2((Math.max(stripeNaoDecl[i]!, 0) + pixNaoDecl[i]!) * ALIQUOTA));
  const tot = (v: number[]) => r2(v.reduce((s, x) => s + x, 0));
  const L = (label: string, tipo: LinhaRel["tipo"], valores: number[]): LinhaRel => ({ label, tipo, valores, total: tot(valores) });
  return {
    titulo: TITULO.conciliacao,
    meses,
    linhas: [
      L("Receita declarada no PGDAS-D", "total", declarada),
      L("Da qual vendas do Stripe", "sub", declStripe),
      L("Declarada sem Stripe", "item", declSemStripe),
      L("Entrou no Inter (tudo)", "item", entrou),
      L("(-) Repasses do Stripe", "sub", stripe),
      L("Pix, boleto e outros recebidos", "item", pix),
      L("Declarada sem Stripe menos Pix, boleto e outros (negativo = recebido e não declarado)", "total", difPix),
      L("Vendas no Stripe, valor cheio", "item", cheio),
      L("Stripe não declarado (valor cheio menos o declarado)", "total", stripeNaoDecl),
      L("DAS adicional estimado (15,5%), sem juros e multa", "total", das),
    ],
    notas: [
      "Meses provisórios (sem PGDAS-D lançado) não entram nas linhas de diferença nem de DAS adicional.",
      "Quanto do Stripe entrou em cada declaração é informado no formulário da aba DRE contábil (campo \"Vendas do Stripe incluídas\"). Um valor negativo em um mês, e positivo em outro, indica venda declarada em mês diferente do recebimento.",
      "O DAS adicional soma o Stripe não declarado e o Pix recebido e não declarado. Só o contador confirma o que entrou em cada declaração e decide a retificação.",
      "Clientes de teste dos sócios já estão fora das faturas do Stripe.",
    ],
  };
}

function construir(db: Db, agora: number): Partial<Record<TipoRelatorio, Relatorio>> {
  const out: Partial<Record<TipoRelatorio, Relatorio>> = {};
  const dre = dreOficial(db, agora);
  if (dre.vazio) return out;
  out.dre = { titulo: TITULO.dre, meses: dre.meses, linhas: dre.linhas as LinhaRel[], notas: dre.notas };
  const bal = balancoOficial(db, agora);
  if (!bal.vazio) {
    out.balanco = { titulo: TITULO.balanco, meses: bal.meses, linhas: bal.balanco as LinhaRel[], notas: bal.notas };
    out.balancete = {
      titulo: TITULO.balancete, meses: bal.meses, notas: bal.notas,
      linhas: bal.balancete.map((c) => ({ label: `${c.codigo}  ${c.nome}`, tipo: "item" as const, valores: c.meses.map((x) => x.final) })),
    };
  }
  const c = conciliacao(db, agora);
  if (c) out.conciliacao = c;
  const mg = margemPorModo(db, agora);
  if (!mg.vazio) {
    const zero = mg.meses.map(() => 0);
    out.margem = {
      titulo: TITULO.margem, meses: mg.meses, notas: mg.notas,
      linhas: [
        ...mg.modos.flatMap((m) => [{ label: m.nome, tipo: "grupo" as const, valores: zero }, ...m.linhas]),
        { label: "Total da empresa", tipo: "grupo" as const, valores: zero },
        ...mg.total,
      ],
    };
  }
  return out;
}

export function relatoriosAuto(db: Db): boolean {
  return row<{ valor: string }>(db, "select valor from fin_config where chave = 'relatorios_auto'")?.valor !== "0";
}
export function definirRelatoriosAuto(db: Db, ativo: boolean): void {
  run(db, "insert into fin_config (chave, valor) values ('relatorios_auto', ?) on conflict(chave) do update set valor = excluded.valor", ativo ? "1" : "0");
}

/** Guarda uma versão nova de cada relatório cujo conteúdo mudou. `forcar` guarda mesmo sem mudança (botão "Gerar agora"). */
export function gerarRelatorios(db: Db, agora: number, gatilho: "manual" | "automatico", forcar = false): { gerados: TipoRelatorio[] } {
  if (gatilho === "automatico" && !relatoriosAuto(db)) return { gerados: [] };
  const feitos = construir(db, agora);
  const gerados: TipoRelatorio[] = [];
  for (const tipo of TIPOS) {
    const r = feitos[tipo];
    if (!r) continue;
    const conteudo = JSON.stringify(r);
    const h = hash(conteudo);
    const ultimo = row<{ hash: string }>(db, "select hash from fin_relatorio where tipo = ? order by id desc limit 1", tipo);
    if (!forcar && ultimo?.hash === h) continue;
    run(db, "insert into fin_relatorio (tipo, ref, gerado_em, gatilho, hash, conteudo) values (?, ?, ?, ?, ?, ?)", tipo, r.meses[r.meses.length - 1]!.mes, agora, gatilho, h, conteudo);
    run(db, "delete from fin_relatorio where tipo = ? and id not in (select id from fin_relatorio where tipo = ? order by id desc limit ?)", tipo, tipo, GUARDAR);
    gerados.push(tipo);
  }
  return { gerados };
}

/** Chamada depois de cada lançamento que muda os números. Nunca atrapalha a ação que a chamou. */
export function atualizarRelatorios(db: Db, agora: number): void {
  try { gerarRelatorios(db, agora, "automatico"); } catch { /* o relatório sai na próxima rotina */ }
}

export function listarRelatorios(db: Db) {
  const itens = rows<{ id: number; tipo: TipoRelatorio; ref: string; gerado_em: number; gatilho: string }>(db, "select id, tipo, ref, gerado_em, gatilho from fin_relatorio order by id desc");
  return {
    auto: relatoriosAuto(db),
    hoje: brtDay(Date.now()),
    tipos: TIPOS.map((t) => ({ tipo: t, titulo: TITULO[t], versoes: itens.filter((i) => i.tipo === t).map((i) => ({ id: i.id, ref: i.ref, geradoEm: i.gerado_em, gatilho: i.gatilho })) })),
  };
}

export function lerRelatorio(db: Db, id: number): (Relatorio & { id: number; tipo: TipoRelatorio; geradoEm: number; gatilho: string }) | null {
  const a = row<{ id: number; tipo: TipoRelatorio; gerado_em: number; gatilho: string; conteudo: string }>(db, "select id, tipo, gerado_em, gatilho, conteudo from fin_relatorio where id = ?", id);
  return a ? { ...(JSON.parse(a.conteudo) as Relatorio), id: a.id, tipo: a.tipo, geradoEm: a.gerado_em, gatilho: a.gatilho } : null;
}

const fmt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quando = (ms: number) => new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Texto para o Jarvis: sem tipo, o índice do que existe; com tipo, a última versão em tabela. `gerar` guarda uma versão com os dados de agora antes de ler. */
export function relatorioTexto(db: Db, agora: number, tipo?: string, gerar = false): string {
  if (gerar) gerarRelatorios(db, agora, "manual", true);
  const l = listarRelatorios(db);
  if (!tipo) {
    const linhas = l.tipos.map((t) => `- ${t.tipo}: ${t.titulo}. ${t.versoes.length ? `${t.versoes.length} versão(ões), a última de ${quando(t.versoes[0]!.geradoEm)} (até ${t.versoes[0]!.ref}).` : "ainda sem versão."}`);
    return `Relatórios financeiros (geração automática ${l.auto ? "ligada" : "desligada"}). Peça um por tipo: dre, balanco, balancete, conciliacao ou margem (margem e resultado por modo, autônomo × clínica).\n${linhas.join("\n")}`;
  }
  const t = l.tipos.find((x) => x.tipo === tipo);
  if (!t) return `Tipo desconhecido. Use: ${TIPOS.join(", ")}.`;
  if (!t.versoes.length) return `Ainda não há ${t.titulo}. Lance o PGDAS-D de um mês (aba DRE contábil) ou chame de novo com gerar=true.`;
  const r = lerRelatorio(db, t.versoes[0]!.id)!;
  const cab = ["", ...r.meses.map((m) => `${m.rotulo}${m.status === "provisorio" ? "*" : ""}`), ...(r.linhas.some((x) => x.total !== undefined) ? ["Total"] : [])].join(" | ");
  const corpo = r.linhas.map((x) => [x.label, ...x.valores.map((v) => (x.tipo === "grupo" ? "" : x.tipo === "pct" ? `${v}%` : fmt(v))), ...(x.total !== undefined && x.tipo !== "pct" && x.tipo !== "grupo" ? [fmt(x.total)] : [])].join(" | "));
  return `${r.titulo}, versão de ${quando(r.geradoEm)} (${r.gatilho === "automatico" ? "gerada sozinha" : "gerada por pedido"}). Valores em R$; * = mês provisório (sem PGDAS-D).\n${cab}\n${corpo.join("\n")}\n\nNotas:\n${r.notas.map((n) => `- ${n}`).join("\n")}`;
}
