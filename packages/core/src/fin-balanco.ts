// Balancete e balanço patrimonial por mês, no mesmo regime e com os mesmos números da DRE contábil.
// Caixa vem do extrato do Inter; resultado, da DRE. O que não fecha entre os dois aparece numa conta própria
// ("Diferenças a conciliar") em vez de ser escondido: é a lista de trabalho do contador.
import { BrainError } from "./brain";
import { categoria } from "./fin";
import { dreOficial } from "./fin-dre-oficial";
import { row, rows, run, type Db } from "./sql";

const r2 = (n: number) => Math.round(n * 100) / 100 + 0; // "+ 0" evita -0
const fimDoMes = (m: string) => `${m}-31`; // comparação de texto AAAA-MM-DD: qualquer dia do mês é <= "-31"
const CAPITAL_SOCIAL = 1000;

const cfg = (db: Db, chave: string, padrao: number): number => {
  const a = row<{ valor: string }>(db, "select valor from fin_config where chave = ?", chave);
  const n = a ? Number(a.valor) : NaN;
  return Number.isFinite(n) ? n : padrao;
};

export function balancoConfig(db: Db) {
  return { saldoInicial: cfg(db, "bp_saldo_inicial", 0), capitalSocial: cfg(db, "bp_capital_social", CAPITAL_SOCIAL), capitalIntegralizado: cfg(db, "bp_capital_integralizado", 0) };
}

export function salvarBalancoConfig(db: Db, b: { saldoInicial?: unknown; capitalSocial?: unknown; capitalIntegralizado?: unknown }): void {
  const put = (chave: string, v: unknown, nome: string, min = 0) => {
    if (v === undefined || v === null || v === "") return;
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > 100_000_000) throw new BrainError("invalid", `${nome} inválido.`);
    run(db, "insert into fin_config (chave, valor) values (?, ?) on conflict(chave) do update set valor = excluded.valor", chave, String(r2(n)));
  };
  put("bp_saldo_inicial", b.saldoInicial, "Saldo inicial", -100_000_000);
  put("bp_capital_social", b.capitalSocial, "Capital social");
  put("bp_capital_integralizado", b.capitalIntegralizado, "Capital integralizado");
  const c = balancoConfig(db);
  if (c.capitalIntegralizado > c.capitalSocial) throw new BrainError("invalid", "O capital integralizado não pode passar do capital social.");
}

interface ExtR { data: string; valor: number; categoria: string | null; conta_id: number | null }
interface ContaR { tipo: string; categoria: string; vencimento: string; valor: number | null; pago_em: string | null; extrato_id: number | null }

export interface ContaBalancete { codigo: string; nome: string; grupo: "Ativo" | "Passivo" | "Patrimônio líquido" | "Receitas" | "Custos e despesas"; saldos: number[] }
export interface LinhaBalanco { label: string; tipo: "grupo" | "item" | "total"; valores: number[] }

export function balancoOficial(db: Db, agora: number) {
  const dre = dreOficial(db, agora);
  if (dre.vazio) return { vazio: true as const, aviso: dre.aviso };
  const meses = dre.meses.map((m) => m.mes);
  const n = meses.length;
  const c = balancoConfig(db);
  const ext = rows<ExtR>(db, "select data, valor, categoria, conta_id from fin_extrato");
  const contas = rows<ContaR>(db, "select tipo, categoria, vencimento, valor, pago_em, extrato_id from fin_contas");
  const por = (f: (fim: string) => number) => meses.map((m) => r2(f(fimDoMes(m))));
  const acum = (v: number[]) => { let a = 0; return v.map((x) => (a = r2(a + x))); };
  const imposto = (x: { categoria: string }) => categoria(x.categoria, false) === "Impostos e Taxas";

  // Ativo
  const caixa = por((fim) => c.saldoInicial + ext.filter((e) => e.data <= fim).reduce((s, e) => s + e.valor, 0));
  const receber = por((fim) => contas.filter((x) => x.tipo === "receber" && x.valor && x.vencimento <= fim && (!x.pago_em || x.pago_em > fim)).reduce((s, x) => s + x.valor!, 0));
  // Passivo (valores positivos = quanto a empresa deve)
  const fornecedores = por((fim) => contas.filter((x) => x.tipo === "pagar" && x.valor && !imposto(x) && x.vencimento <= fim && (!x.pago_em || x.pago_em > fim)).reduce((s, x) => s + x.valor!, 0));
  const dasCompetencia = acum(dre.series.das.map((v, i) => r2(v + dre.series.juros[i]!)));
  const impostoPago = por((fim) =>
    contas.filter((x) => x.tipo === "pagar" && x.valor && imposto(x) && x.pago_em && x.pago_em <= fim).reduce((s, x) => s + x.valor!, 0)
    + ext.filter((e) => e.valor < 0 && e.conta_id === null && e.data <= fim && categoria(e.categoria, false) === "Impostos e Taxas").reduce((s, e) => s - e.valor, 0));
  const das = dasCompetencia.map((v, i) => r2(v - impostoPago[i]!));
  const foraInter = por((fim) => contas.filter((x) => x.tipo === "pagar" && x.valor && x.pago_em && x.extrato_id === null && x.pago_em <= fim).reduce((s, x) => s + x.valor!, 0));
  // Patrimônio líquido e resultado
  const aIntegralizar = c.capitalSocial - c.capitalIntegralizado;
  const s = dre.series;
  const receitaAc = acum(s.receita);
  const dasAc = acum(s.das);
  const cmvAc = acum(s.cmv);
  const opexAc = s.opex.map((o) => ({ cat: o.cat, v: acum(o.valores) }));
  const finAc = acum(s.financeiras.map((v, i) => r2(v + s.juros[i]!)));

  const cod: Record<string, string> = { "Pessoal": "6.1.01", "Marketing e Vendas": "6.1.02", "Tecnologia/Ferramentas": "6.1.03", "Administrativas": "6.1.04", "Outras Despesas": "6.1.05" };
  // Sinal único: débito positivo, crédito negativo. A soma de todas as contas é zero em cada mês.
  const base: ContaBalancete[] = [
    { codigo: "1.1.01.001", nome: "Banco Inter (conta corrente)", grupo: "Ativo", saldos: caixa },
    { codigo: "1.1.02.001", nome: "Clientes a receber", grupo: "Ativo", saldos: receber },
    { codigo: "2.1.01.001", nome: "Fornecedores e contas a pagar", grupo: "Passivo", saldos: fornecedores.map((v) => -v) },
    { codigo: "2.1.02.001", nome: "Simples Nacional (DAS) a recolher", grupo: "Passivo", saldos: das.map((v) => -v) },
    { codigo: "2.1.03.001", nome: "Adiantamentos de sócio a reembolsar (cartão do Felipe)", grupo: "Passivo", saldos: foraInter.map((v) => -v) },
    { codigo: "3.1.01", nome: "Capital social", grupo: "Patrimônio líquido", saldos: meses.map(() => -c.capitalSocial) },
    { codigo: "3.1.02", nome: "(-) Capital a integralizar", grupo: "Patrimônio líquido", saldos: meses.map(() => aIntegralizar) },
    { codigo: "4.1.01", nome: "Receita bruta de serviços", grupo: "Receitas", saldos: receitaAc.map((v) => -v) },
    { codigo: "4.2.01", nome: "(-) Deduções: Simples Nacional (DAS)", grupo: "Receitas", saldos: dasAc },
    { codigo: "5.1.01", nome: "Custos dos serviços prestados", grupo: "Custos e despesas", saldos: cmvAc },
    ...opexAc.filter((o) => o.v.some((x) => x !== 0) || o.cat !== "Outras Despesas").map((o) => ({ codigo: cod[o.cat] ?? "6.1.99", nome: o.cat, grupo: "Custos e despesas" as const, saldos: o.v })),
    { codigo: "6.2.01", nome: "Despesas financeiras (tarifas, juros e multas)", grupo: "Custos e despesas", saldos: finAc },
  ];
  const soma = meses.map((_, i) => r2(base.reduce((t, x) => t + x.saldos[i]!, 0)));
  const dif = soma.map((v) => (v === 0 ? 0 : r2(-v)));
  const NOME_DIF = "Diferenças a conciliar (receita declarada × caixa e lançamentos)";
  const contasBal: ContaBalancete[] = [...base, { codigo: "9.9.99", nome: NOME_DIF, grupo: dif.every((v) => v >= 0) ? "Ativo" : "Passivo", saldos: dif }];

  contasBal.forEach((x) => { x.saldos = x.saldos.map((v) => r2(v)); });
  const G = (g: ContaBalancete["grupo"]) => contasBal.filter((x) => x.grupo === g);
  const val = (x: ContaBalancete, i: number, credora: boolean) => r2(credora ? -x.saldos[i]! : x.saldos[i]!);
  const tot = (l: LinhaBalanco[]) => meses.map((_, i) => r2(l.reduce((t, x) => t + x.valores[i]!, 0)));
  // A diferença muda de lado conforme o mês: devedora vai para o ativo, credora para o passivo.
  const difLinha = (credora: boolean): LinhaBalanco => ({ label: `${NOME_DIF}${credora ? " (credora)" : " (devedora)"}`, tipo: "item", valores: dif.map((v) => r2(credora ? (v < 0 ? -v : 0) : v > 0 ? v : 0)) });
  const ativoL: LinhaBalanco[] = [...G("Ativo").filter((x) => x.codigo !== "9.9.99").map((x) => ({ label: x.nome, tipo: "item" as const, valores: meses.map((_, i) => val(x, i, false)) })), ...(dif.some((v) => v > 0) ? [difLinha(false)] : [])];
  const passivoL: LinhaBalanco[] = [...G("Passivo").filter((x) => x.codigo !== "9.9.99").map((x) => ({ label: x.nome, tipo: "item" as const, valores: meses.map((_, i) => val(x, i, true)) })), ...(dif.some((v) => v < 0) ? [difLinha(true)] : [])];
  const lucros = meses.map((_, i) => r2(-[...G("Receitas"), ...G("Custos e despesas")].reduce((t, x) => t + x.saldos[i]!, 0)));
  const plL: LinhaBalanco[] = [
    ...G("Patrimônio líquido").map((x) => ({ label: x.nome, tipo: "item" as const, valores: meses.map((_, i) => val(x, i, true)) })),
    { label: "Lucros (prejuízos) acumulados", tipo: "item", valores: lucros },
  ];
  const tA = tot(ativoL), tP = tot(passivoL), tPL = tot(plL);
  const balanco: LinhaBalanco[] = [
    { label: "ATIVO", tipo: "grupo", valores: meses.map(() => 0) }, ...ativoL, { label: "Total do ativo", tipo: "total", valores: tA },
    { label: "PASSIVO", tipo: "grupo", valores: meses.map(() => 0) }, ...passivoL, { label: "Total do passivo", tipo: "total", valores: tP },
    { label: "PATRIMÔNIO LÍQUIDO", tipo: "grupo", valores: meses.map(() => 0) }, ...plL, { label: "Total do patrimônio líquido", tipo: "total", valores: tPL },
    { label: "Total do passivo + patrimônio líquido", tipo: "total", valores: meses.map((_, i) => r2(tP[i]! + tPL[i]!)) },
  ];
  const balancete = contasBal.map((x) => ({
    codigo: x.codigo, nome: x.nome, grupo: x.grupo,
    meses: x.saldos.map((fim, i) => { const ant = i === 0 ? 0 : x.saldos[i - 1]!; const d = r2(fim - ant); return { anterior: ant, debito: d > 0 ? d : 0, credito: d < 0 ? -d : 0, final: fim }; }),
  }));
  const maxDif = Math.max(...dif.map(Math.abs));
  return {
    vazio: false as const,
    meses: dre.meses,
    balanco,
    balancete,
    fecha: meses.map((_, i) => r2(tA[i]! - tP[i]! - tPL[i]!) === 0),
    config: c,
    notas: [
      "Regime de competência, no mesmo período e com o mesmo resultado da DRE contábil. Valores em R$.",
      "Caixa = soma do extrato do Inter (mais o saldo inicial configurado). Clientes a receber e fornecedores vêm das contas lançadas no Brain; o DAS a recolher é o DAS e os juros da competência menos o que já foi pago.",
      `Despesas da empresa pagas no cartão pessoal do Felipe ficam no passivo como adiantamento de sócio até serem reembolsadas. Hoje: ${(foraInter[n - 1] ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`,
      `Capital social de ${c.capitalSocial.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${aIntegralizar > 0 ? `, com ${aIntegralizar.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} ainda não integralizado (conta redutora do patrimônio líquido)` : ", integralizado"}.`,
      maxDif > 0 ? "A conta 'Diferenças a conciliar' junta o que a receita declarada, o caixa e os lançamentos ainda não explicam (prazo de recebimento do Stripe, pagamentos de sócios, lançamentos sem conta). O contador deve zerá-la antes de enviar a investidores." : "Todos os lançamentos estão conciliados.",
      "Demonstração gerencial, não auditada.",
    ],
  };
}
