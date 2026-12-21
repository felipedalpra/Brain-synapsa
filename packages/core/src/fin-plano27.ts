// Planejamento financeiro 2027: premissas editáveis, 3 cenários, DRE e caixa projetados mês a mês.
// Vem da planilha "Synapsa | Planejamento Financeiro 2027" (dez/2026). O que a planilha deixa pendente
// (pró-labore, contratações, aporte) fica marcado como pendente aqui também, sem inventar número.
import { BrainError } from "./brain";
import { row, run, type Db } from "./sql";

const r2 = (n: number) => Math.round(n * 100) / 100;
export type Cenario = "conservador" | "realista" | "ambicioso";
export const CENARIOS: Cenario[] = ["conservador", "realista", "ambicioso"];

/** Fechamento de cada trimestre (Q1..Q4). */
type Q4 = [number, number, number, number];

export interface Plano27 {
  /** Ponto de partida (dez/2026). */
  base: { autonomos: number; clinicas: number; mrrAutonomos: number; mrrClinicas: number; caixa: number };
  ticket: { autonomo: number; clinica: number; colaborador: number; social: number };
  /** Mês (1 a 12) em que o primeiro colaborador pagante entra. */
  colaboradoresInicio: number;
  volumes: Record<Cenario, { autonomos: Q4; clinicas: Q4; colaboradores: Q4; social: number[] }>;
  despesas: {
    tributosPct: number; stripePct: number; influencerAtribuidoPct: number; influencerComissaoPct: number;
    vercel: number; railway: number; ia: number; whatsapp: number; contabilidade: number; eventos: number; juridico: number; outras: number;
  };
  /** Pró-labore por sócio e contratações. `confirmado` falso = simulação, aparece como pendente. */
  pessoas: {
    socios: number;
    proLaboreTeto: number[]; // 12 meses, por sócio
    proLaboreConfirmado: boolean;
    contratacoes: { funcao: string; inicio: number | null; valor: number; encargosPct: number }[];
  };
  caixa: { reservaMinima: Q4; aporte: number; aporteMes: number; aporteConfirmado: boolean };
  /** Metas aprovadas (referência para comparar). */
  meta: { mrrDezembro: Record<Cenario, number>; faturamentoAnual: Record<Cenario, number> };
}

export const PLANO27_PADRAO: Plano27 = {
  base: { autonomos: 7, clinicas: 3, mrrAutonomos: 343, mrrClinicas: 1030, caixa: 2289.65 },
  ticket: { autonomo: 79, clinica: 350, colaborador: 10, social: 2000 },
  colaboradoresInicio: 2,
  volumes: {
    conservador: { autonomos: [25.25, 43.5, 61.75, 80], clinicas: [6, 9, 12, 15], colaboradores: [50, 100, 150, 200], social: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1] },
    realista: { autonomos: [25, 60, 90, 120], clinicas: [8, 15, 21, 25], colaboradores: [35, 185, 340, 500], social: [0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0, 2] },
    ambicioso: { autonomos: [67.75, 128.5, 189.25, 250], clinicas: [14.75, 26.5, 38.25, 50], colaboradores: [250, 500, 750, 1000], social: [0, 0, 0, 0, 1, 1, 0, 1, 2, 1, 1, 1] },
  },
  despesas: {
    tributosPct: 0.16, stripePct: 0.01, influencerAtribuidoPct: 0.2, influencerComissaoPct: 0.15,
    vercel: 300, railway: 300, ia: 155.73, whatsapp: 182.35, contabilidade: 200, eventos: 166.67, juridico: 290, outras: 0,
  },
  pessoas: {
    socios: 4,
    proLaboreTeto: [0, 0, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500],
    proLaboreConfirmado: false,
    contratacoes: [
      { funcao: "Tecnologia", inicio: null, valor: 1200, encargosPct: 0 },
      { funcao: "Growth", inicio: null, valor: 1200, encargosPct: 0 },
      { funcao: "Customer Success", inicio: null, valor: 1200, encargosPct: 0 },
    ],
  },
  caixa: { reservaMinima: [9000, 21000, 33000, 45000], aporte: 20000, aporteMes: 1, aporteConfirmado: false },
  meta: {
    mrrDezembro: { conservador: 13570, realista: 23000, ambicioso: 47250 },
    faturamentoAnual: { conservador: 99757, realista: 161308, ambicioso: 330677 },
  },
};

export interface MesPlano {
  mes: string; // AAAA-MM
  autonomos: number; clinicas: number; colaboradores: number; social: number;
  mrr: number; receitaBruta: number; tributos: number; receitaLiquida: number;
  custosDiretos: number; lucroBruto: number; margemBruta: number;
  despesasOperacionais: number; pessoas: number; ebitda: number;
  caixaFinal: number; reservaMinima: number;
}
export interface ResultadoPlano27 {
  cenario: Cenario;
  meses: MesPlano[];
  anual: { receitaBruta: number; receitaLiquida: number; lucroBruto: number; margemBruta: number; ebitda: number; mrrDezembro: number; arr: number; caixaDezembro: number; menorCaixa: number; mesMenorCaixa: string; faltaParaReserva: number };
  trimestres: { q: number; mrr: number; receitaBruta: number; autonomos: number; clinicas: number; colaboradores: number }[];
  meta: { mrrDezembro: number; faturamentoAnual: number; difMrr: number; difFaturamento: number };
  pendencias: string[];
}

/** Valor no mês m (1..12): sobe em linha reta até o fechamento do trimestre, partindo do fechamento anterior. */
function trajetoria(base: number, q: Q4, m: number, inteiro = true): number {
  const tri = Math.floor((m - 1) / 3);
  const ini = tri === 0 ? base : q[tri - 1]!;
  const fim = q[tri]!;
  const passo = ((m - 1) % 3) + 1;
  const v = ini + ((fim - ini) * passo) / 3;
  return inteiro ? Math.floor(v + 1e-9) : v;
}

export function calcularPlano27(p: Plano27, cenario: Cenario, ano = 2027): ResultadoPlano27 {
  if (!CENARIOS.includes(cenario)) throw new BrainError("invalid", "Cenário inválido.");
  const v = p.volumes[cenario];
  const d = p.despesas;
  const meses: MesPlano[] = [];
  let caixa = p.base.caixa;
  let menor = Infinity, mesMenor = "";
  let faltaReserva = 0;
  for (let m = 1; m <= 12; m++) {
    const mes = `${ano}-${String(m).padStart(2, "0")}`;
    // O fechamento do trimestre é o alvo; entre os fechamentos o crescimento é linear. Os números do trimestre são inteiros (pessoas).
    const aut = m % 3 === 0 ? Math.round(v.autonomos[m / 3 - 1]!) : trajetoria(p.base.autonomos, v.autonomos, m);
    const cli = m % 3 === 0 ? Math.round(v.clinicas[m / 3 - 1]!) : trajetoria(p.base.clinicas, v.clinicas, m);
    const col = m < p.colaboradoresInicio ? 0 : m % 3 === 0 ? Math.round(v.colaboradores[m / 3 - 1]!) : trajetoria(0, v.colaboradores, m);
    const soc = v.social[m - 1] ?? 0;
    const mrrAut = p.base.mrrAutonomos + Math.max(0, aut - p.base.autonomos) * p.ticket.autonomo;
    const mrrCli = p.base.mrrClinicas + Math.max(0, cli - p.base.clinicas) * p.ticket.clinica;
    const mrrEmp = col * p.ticket.colaborador;
    const mrr = r2(mrrAut + mrrCli + mrrEmp);
    const receita = r2(mrr + soc * p.ticket.social);
    const tributos = r2(receita * d.tributosPct);
    const liquida = r2(receita - tributos);
    const custos = r2(d.vercel + d.railway + d.ia + d.whatsapp + receita * d.stripePct);
    const lucroBruto = r2(liquida - custos);
    const novosAut = Math.max(0, mrrAut - p.base.mrrAutonomos);
    const comissao = novosAut * d.influencerAtribuidoPct * d.influencerComissaoPct;
    const opex = r2(d.contabilidade + d.eventos + d.juridico + d.outras + comissao);
    const proLabore = r2((p.pessoas.proLaboreTeto[m - 1] ?? 0) * p.pessoas.socios);
    const contrat = r2(p.pessoas.contratacoes.reduce((s, c) => s + (c.inicio !== null && m >= c.inicio ? c.valor * (1 + c.encargosPct) : 0), 0));
    const pessoas = r2(proLabore + contrat);
    const ebitda = r2(lucroBruto - opex - pessoas);
    const aporte = p.caixa.aporteConfirmado && m === p.caixa.aporteMes ? p.caixa.aporte : 0;
    caixa = r2(caixa + ebitda + aporte);
    const reserva = p.caixa.reservaMinima[Math.floor((m - 1) / 3)]!;
    if (caixa < menor) { menor = caixa; mesMenor = mes; }
    if (m === 12) faltaReserva = Math.max(0, r2(reserva - caixa));
    meses.push({ mes, autonomos: aut, clinicas: cli, colaboradores: col, social: soc, mrr, receitaBruta: receita, tributos, receitaLiquida: liquida, custosDiretos: custos, lucroBruto, margemBruta: liquida > 0 ? r2(lucroBruto / liquida) : 0, despesasOperacionais: opex, pessoas, ebitda, caixaFinal: caixa, reservaMinima: reserva });
  }
  const soma = (f: (x: MesPlano) => number) => r2(meses.reduce((s, x) => s + f(x), 0));
  const dez = meses[11]!;
  const receitaBruta = soma((x) => x.receitaBruta);
  const liquida = soma((x) => x.receitaLiquida);
  const lucroBruto = soma((x) => x.lucroBruto);
  const trimestres = [1, 2, 3, 4].map((q) => {
    const f = meses.slice((q - 1) * 3, q * 3);
    const fim = f[2]!;
    return { q, mrr: fim.mrr, receitaBruta: r2(f.reduce((s, x) => s + x.receitaBruta, 0)), autonomos: fim.autonomos, clinicas: fim.clinicas, colaboradores: fim.colaboradores };
  });
  const pendencias: string[] = [];
  if (!p.pessoas.proLaboreConfirmado) pendencias.push("Pró-labore: R$ 500 por sócio a partir de março (teto do plano estratégico) entra como simulação, condicionado ao caixa; falta confirmar e definir os degraus seguintes.");
  if (p.pessoas.contratacoes.every((c) => c.inicio === null)) pendencias.push("Contratações (Tecnologia, Growth, Customer Success): nenhuma tem mês de início, então o custo é zero.");
  if (!p.caixa.aporteConfirmado) pendencias.push(`Aporte de R$ ${p.caixa.aporte.toLocaleString("pt-BR")}: é proposta, não está contado no caixa até a data e o valor serem confirmados.`);
  pendencias.push("Alíquota de tributos (16%) e contabilidade (R$ 200) são referências a confirmar com o contador.");
  pendencias.push("Vercel e Railway (R$ 300 cada) são estimativas do fundador; o Railway real em dezembro foi R$ 201,48.");
  const meta = { mrrDezembro: p.meta.mrrDezembro[cenario], faturamentoAnual: p.meta.faturamentoAnual[cenario] };
  return {
    cenario, meses,
    anual: {
      receitaBruta, receitaLiquida: liquida, lucroBruto, margemBruta: liquida > 0 ? r2(lucroBruto / liquida) : 0,
      ebitda: soma((x) => x.ebitda), mrrDezembro: dez.mrr, arr: r2(dez.mrr * 12), caixaDezembro: dez.caixaFinal,
      menorCaixa: menor, mesMenorCaixa: mesMenor, faltaParaReserva: faltaReserva,
    },
    trimestres,
    meta: { ...meta, difMrr: r2(dez.mrr - meta.mrrDezembro), difFaturamento: r2(receitaBruta - meta.faturamentoAnual) },
    pendencias,
  };
}

// ---- Guardar e ler ---------------------------------------------------------------------------

const CHAVE = "plano27";

const num = (x: unknown, nome: string, min = 0, max = 10_000_000): number => {
  const n = Number(x);
  if (!Number.isFinite(n) || n < min || n > max) throw new BrainError("invalid", `${nome} fora do intervalo.`);
  return n;
};
const lista = (x: unknown, nome: string, n: number): number[] => {
  if (!Array.isArray(x) || x.length !== n) throw new BrainError("invalid", `${nome} precisa ter ${n} valores.`);
  return x.map((v, i) => num(v, `${nome}[${i + 1}]`));
};

/** Junta o que foi guardado com o padrão. Só aceita os campos conhecidos, com checagem de tipo. */
export function mesclarPlano27(atual: Plano27, entrada: unknown): Plano27 {
  if (!entrada || typeof entrada !== "object") throw new BrainError("invalid", "Corpo inválido.");
  const e = entrada as Record<string, any>;
  const p: Plano27 = JSON.parse(JSON.stringify(atual));
  if (e.base) for (const k of Object.keys(p.base) as (keyof Plano27["base"])[]) if (e.base[k] !== undefined) p.base[k] = num(e.base[k], `base.${k}`);
  if (e.ticket) for (const k of Object.keys(p.ticket) as (keyof Plano27["ticket"])[]) if (e.ticket[k] !== undefined) p.ticket[k] = num(e.ticket[k], `ticket.${k}`);
  if (e.colaboradoresInicio !== undefined) p.colaboradoresInicio = Math.round(num(e.colaboradoresInicio, "colaboradoresInicio", 1, 12));
  if (e.despesas) for (const k of Object.keys(p.despesas) as (keyof Plano27["despesas"])[]) if (e.despesas[k] !== undefined) p.despesas[k] = num(e.despesas[k], `despesas.${k}`, 0, k.endsWith("Pct") ? 1 : 10_000_000);
  if (e.volumes) for (const c of CENARIOS) {
    const x = e.volumes[c];
    if (!x) continue;
    if (x.autonomos) p.volumes[c].autonomos = lista(x.autonomos, `volumes.${c}.autonomos`, 4) as Q4;
    if (x.clinicas) p.volumes[c].clinicas = lista(x.clinicas, `volumes.${c}.clinicas`, 4) as Q4;
    if (x.colaboradores) p.volumes[c].colaboradores = lista(x.colaboradores, `volumes.${c}.colaboradores`, 4) as Q4;
    if (x.social) p.volumes[c].social = lista(x.social, `volumes.${c}.social`, 12);
  }
  if (e.pessoas) {
    if (e.pessoas.socios !== undefined) p.pessoas.socios = Math.round(num(e.pessoas.socios, "pessoas.socios", 0, 20));
    if (e.pessoas.proLaboreTeto) p.pessoas.proLaboreTeto = lista(e.pessoas.proLaboreTeto, "pessoas.proLaboreTeto", 12);
    if (e.pessoas.proLaboreConfirmado !== undefined) p.pessoas.proLaboreConfirmado = e.pessoas.proLaboreConfirmado === true;
    if (Array.isArray(e.pessoas.contratacoes)) {
      p.pessoas.contratacoes = e.pessoas.contratacoes.slice(0, 20).map((c: any, i: number) => ({
        funcao: String(c?.funcao ?? "").trim().slice(0, 60) || `Contratação ${i + 1}`,
        inicio: c?.inicio === null || c?.inicio === undefined || c?.inicio === "" ? null : Math.round(num(c.inicio, "inicio", 1, 12)),
        valor: num(c?.valor ?? 0, "valor"),
        encargosPct: num(c?.encargosPct ?? 0, "encargosPct", 0, 3),
      }));
    }
  }
  if (e.caixa) {
    if (e.caixa.reservaMinima) p.caixa.reservaMinima = lista(e.caixa.reservaMinima, "caixa.reservaMinima", 4) as Q4;
    if (e.caixa.aporte !== undefined) p.caixa.aporte = num(e.caixa.aporte, "caixa.aporte");
    if (e.caixa.aporteMes !== undefined) p.caixa.aporteMes = Math.round(num(e.caixa.aporteMes, "caixa.aporteMes", 1, 12));
    if (e.caixa.aporteConfirmado !== undefined) p.caixa.aporteConfirmado = e.caixa.aporteConfirmado === true;
  }
  return p;
}

export function plano27Ler(db: Db): Plano27 {
  const a = row<{ valor: string }>(db, "select valor from fin_config where chave = ?", CHAVE);
  if (!a?.valor) return PLANO27_PADRAO;
  try { return mesclarPlano27(PLANO27_PADRAO, JSON.parse(a.valor)); } catch { return PLANO27_PADRAO; }
}

export function plano27Salvar(db: Db, entrada: unknown): Plano27 {
  const novo = mesclarPlano27(plano27Ler(db), entrada);
  run(db, "insert into fin_config (chave, valor) values (?, ?) on conflict(chave) do update set valor = excluded.valor", CHAVE, JSON.stringify(novo));
  return novo;
}

export function plano27Painel(db: Db, cenario: string | null) {
  const c = (CENARIOS as string[]).includes(cenario ?? "") ? (cenario as Cenario) : "realista";
  const plano = plano27Ler(db);
  return { plano, cenarios: CENARIOS, resultados: Object.fromEntries(CENARIOS.map((x) => [x, calcularPlano27(plano, x)])) as Record<Cenario, ResultadoPlano27>, cenario: c };
}
