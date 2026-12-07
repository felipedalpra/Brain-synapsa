// DRE contábil (CPC 26) para investidores, por competência. A receita bruta é a declarada no PGDAS-D (a que a Receita e o contador aceitam);
// o Brain entra como conciliação e como estimativa dos meses ainda não declarados, que saem marcados como provisórios.
import { BrainError, brtDay } from "./brain";
import { finMovimentosCompetencia, CATEGORIAS_DESPESA } from "./fin";
import { row, rows, run, type Db } from "./sql";

const r2 = (n: number) => Math.round(n * 100) / 100;
const ALIQUOTA_ANEXO_V = 0.155; // faixa 1 do Anexo V (RBT12 até R$ 180 mil), usada só para estimar o DAS de mês não declarado
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const mesDe = (d: string) => d.slice(0, 7);
const ROT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotulo = (m: string) => `${ROT[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}`;
const soma = (m: string, a = 1) => { const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + a; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };

export interface FiscalIn { mes?: unknown; receita?: unknown; irpj?: unknown; csll?: unknown; cofins?: unknown; pis?: unknown; cpp?: unknown; iss?: unknown; juros?: unknown; receitaStripe?: unknown }
interface FiscalRow { mes: string; receita: number; irpj: number; csll: number; cofins: number; pis: number; cpp: number; iss: number; juros: number }

const valor = (v: unknown, nome: string, padrao?: number): number => {
  if (v === undefined || v === null || v === "") { if (padrao !== undefined) return padrao; throw new BrainError("invalid", `Falta ${nome}.`); }
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) throw new BrainError("invalid", `${nome} inválido.`);
  return r2(n);
};

/** Guarda (ou corrige) o que o PGDAS-D declarou num mês: receita bruta e o DAS por tributo. */
export function salvarFiscal(db: Db, agora: number, i: FiscalIn): string {
  const mes = String(i.mes ?? "");
  if (!MES.test(mes)) throw new BrainError("invalid", "Mês deve ser AAAA-MM.");
  const v = { receita: valor(i.receita, "a receita"), irpj: valor(i.irpj, "IRPJ", 0), csll: valor(i.csll, "CSLL", 0), cofins: valor(i.cofins, "COFINS", 0), pis: valor(i.pis, "PIS", 0), cpp: valor(i.cpp, "INSS/CPP", 0), iss: valor(i.iss, "ISS", 0), juros: valor(i.juros, "juros", 0) };
  run(db, `insert into fin_fiscal (mes, receita, irpj, csll, cofins, pis, cpp, iss, juros, atualizado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(mes) do update set receita = excluded.receita, irpj = excluded.irpj, csll = excluded.csll, cofins = excluded.cofins, pis = excluded.pis, cpp = excluded.cpp, iss = excluded.iss, juros = excluded.juros, atualizado_em = excluded.atualizado_em`,
    mes, v.receita, v.irpj, v.csll, v.cofins, v.pis, v.cpp, v.iss, v.juros, agora);
  if (i.receitaStripe !== undefined && i.receitaStripe !== null && i.receitaStripe !== "") {
    const st = valor(i.receitaStripe, "a receita do Stripe");
    if (st > v.receita) throw new BrainError("invalid", "A receita do Stripe não pode passar da receita do mês.");
    run(db, "insert into fin_fiscal_stripe (mes, valor) values (?, ?) on conflict(mes) do update set valor = excluded.valor", mes, st);
  }
  return mes;
}

export function removerFiscal(db: Db, mes: unknown): void {
  if (!MES.test(String(mes))) throw new BrainError("invalid", "Mês deve ser AAAA-MM.");
  run(db, "delete from fin_fiscal where mes = ?", String(mes));
  run(db, "delete from fin_fiscal_stripe where mes = ?", String(mes));
}

export type LinhaOficial = { label: string; tipo: "total" | "item" | "sub" | "pct"; valores: number[]; total: number };

export function dreOficial(db: Db, agora: number) {
  const fiscais = rows<FiscalRow>(db, "select mes, receita, irpj, csll, cofins, pis, cpp, iss, juros from fin_fiscal order by mes");
  const hoje = brtDay(agora);
  const atual = mesDe(hoje);
  const primeiro = fiscais[0]?.mes;
  if (!primeiro) return { vazio: true as const, aviso: "Ainda não há dados do PGDAS-D no Brain. Cadastre a receita declarada e o DAS de cada mês." };
  const ultimo = soma(atual, -1); // o mês corrente ainda está aberto
  const meses: string[] = [];
  for (let m = primeiro; m <= ultimo; m = soma(m)) meses.push(m);
  if (!meses.length) return { vazio: true as const, aviso: "Ainda não há mês fechado para mostrar." };

  const { entradas, despesas } = finMovimentosCompetencia(db, agora);
  const porMes = (l: { data: string; valor: number; cat: string }[], m: string, cat?: string) => r2(l.filter((x) => mesDe(x.data) === m && (!cat || x.cat === cat)).reduce((s, x) => s + x.valor, 0));
  const fisc = new Map(fiscais.map((f) => [f.mes, f]));

  const status = meses.map((m) => (fisc.has(m) ? "declarado" : "provisorio") as "declarado" | "provisorio");
  const recBrain = meses.map((m) => porMes(entradas, m));
  const receita = meses.map((m, i) => fisc.get(m)?.receita ?? recBrain[i]!);
  const trib = (k: keyof FiscalRow) => meses.map((m) => fisc.get(m)?.[k] as number ?? 0);
  const dasReal = meses.map((m) => { const f = fisc.get(m); return f ? r2(f.irpj + f.csll + f.cofins + f.pis + f.cpp + f.iss) : 0; });
  const das = meses.map((m, i) => (fisc.has(m) ? dasReal[i]! : r2(receita[i]! * ALIQUOTA_ANEXO_V)));
  const liquida = meses.map((_, i) => r2(receita[i]! - das[i]!));
  const cat = (c: string) => meses.map((m) => porMes(despesas, m, c));
  const cmv = cat("Custos Diretos (CMV)");
  const lucroBruto = meses.map((_, i) => r2(liquida[i]! - cmv[i]!));
  const opexCats = ["Pessoal", "Marketing e Vendas", "Tecnologia/Ferramentas", "Administrativas", "Outras Despesas"];
  const opex = opexCats.map((c) => ({ c, v: cat(c) }));
  const totalOpex = meses.map((_, i) => r2(opex.reduce((s, o) => s + o.v[i]!, 0)));
  const operacional = meses.map((_, i) => r2(lucroBruto[i]! - totalOpex[i]!));
  const fin = meses.map((m, i) => r2(cat("Financeiras")[i]! + (fisc.get(m)?.juros ?? 0)));
  const resultado = meses.map((_, i) => r2(operacional[i]! - fin[i]!));
  const tot = (v: number[]) => r2(v.reduce((s, x) => s + x, 0));
  const L = (label: string, tipo: LinhaOficial["tipo"], valores: number[]): LinhaOficial => ({ label, tipo, valores, total: tipo === "pct" ? 0 : tot(valores) });
  const pct = (a: number[], b: number[]): LinhaOficial => ({ label: "", tipo: "pct", valores: a.map((x, i) => (b[i]! > 0 ? Math.round((x / b[i]!) * 1000) / 10 : 0)), total: tot(b) > 0 ? Math.round((tot(a) / tot(b)) * 1000) / 10 : 0 });

  const linhas: LinhaOficial[] = [
    L("Receita bruta de serviços (assinaturas)", "total", receita),
    L("(-) Deduções: Simples Nacional (DAS)", "item", das),
    ...(meses.some((m) => fisc.has(m)) ? [
      L("IRPJ", "sub", trib("irpj")), L("CSLL", "sub", trib("csll")), L("COFINS", "sub", trib("cofins")), L("PIS/Pasep", "sub", trib("pis")), L("INSS/CPP", "sub", trib("cpp")), L("ISS", "sub", trib("iss")),
    ] : []),
    L("Receita líquida", "total", liquida),
    L("(-) Custos dos serviços prestados", "item", cmv),
    L("Lucro bruto", "total", lucroBruto),
    { ...pct(lucroBruto, receita), label: "Margem bruta (% da receita bruta)" },
    ...opex.filter((o) => tot(o.v) > 0 || o.c !== "Outras Despesas").map((o) => L(`(-) ${o.c}`, "item", o.v)),
    L("Resultado operacional", "total", operacional),
    L("(-) Despesas financeiras (tarifas, juros e multas)", "item", fin),
    L("Resultado do período (IRPJ e CSLL já estão no DAS)", "total", resultado),
    { ...pct(resultado, receita), label: "Margem líquida (% da receita bruta)" },
  ];
  // Despesas de categorias que a DRE oficial não mostra por nome (ex.: categorias novas) não podem sumir.
  const conhecidas = new Set(["Custos Diretos (CMV)", ...opexCats, "Financeiras", "Impostos e Taxas"]);
  const extras = CATEGORIAS_DESPESA.filter((c) => !conhecidas.has(c));
  return {
    vazio: false as const,
    meses: meses.map((m, i) => ({ mes: m, rotulo: rotulo(m), status: status[i]! })),
    linhas,
    series: { receita, das, juros: meses.map((m) => fisc.get(m)?.juros ?? 0), cmv, opex: opex.map((o) => ({ cat: o.c, valores: o.v })), financeiras: meses.map((m) => cat("Financeiras")[meses.indexOf(m)]!), resultado },
    conciliacao: {
      brain: recBrain,
      declarada: meses.map((m) => fisc.get(m)?.receita ?? null),
      diferenca: meses.map((m, i) => (fisc.has(m) ? r2(recBrain[i]! - fisc.get(m)!.receita) : null)),
    },
    notas: [
      "Regime de competência. Receita bruta = declarada no PGDAS-D; meses sem declaração usam a receita do Brain e estimam o DAS a 15,5% (Anexo V, faixa 1), e saem marcados como provisórios.",
      "Simples Nacional: IRPJ, CSLL, PIS, COFINS, INSS (CPP) e ISS são recolhidos juntos no DAS. A DRE mostra o DAS inteiro como dedução da receita.",
      "Despesas vêm do extrato e das contas do Brain, por vencimento. Impostos pagos via DAS não são contados duas vezes.",
      "Demonstração gerencial, não auditada. O contador deve validar antes de enviar a investidores.",
      ...(extras.length ? [`Categorias de despesa sem linha própria nesta DRE: ${extras.join(", ")}.`] : []),
    ],
  };
}
