// Aba 2027: metas por trimestre, KPIs por pilar, iniciativas (como atingir) e riscos, a partir do Planejamento Estratégico 2027 (v0.15, 21/12/2026).
// O que o Brain já mede (MRR) vem de lá; o resto o Felipe atualiza à mão. Status e valores atuais ficam em fin_config ('estrategia27').
import { BrainError } from "./brain";
import { finPainel } from "./fin";
import { row, run, type Db } from "./sql";

type Q = [number | null, number | null, number | null, number | null];
export interface KpiDef { id: string; pilar: number; nome: string; unidade: "num" | "brl" | "pct"; sentido: "min" | "max"; alvos: Q; auto?: "mrr"; nota?: string }
export interface IniciativaDef { id: string; pilar: number; trimestre: number; titulo: string; responsavel: string; prazo: string }
export interface RiscoDef { id: string; risco: string; responsavel: string; sinal: string; mitigacao: string }

export const KPIS: KpiDef[] = [
  { id: "mrr", pilar: 1, nome: "MRR", unidade: "brl", sentido: "min", alvos: [4895, 11610, 17630, 23000], auto: "mrr", nota: "No Brain: assinaturas ativas. O MRR contratado de dez/2026 é R$ 1.373, incluindo clínicas que ainda não aparecem nas assinaturas." },
  { id: "autonomos", pilar: 1, nome: "Autônomos pagantes", unidade: "num", sentido: "min", alvos: [25, 60, 90, 120] },
  { id: "clinicas", pilar: 1, nome: "Clínicas ativas", unidade: "num", sentido: "min", alvos: [8, 15, 21, 25] },
  { id: "colaboradores", pilar: 1, nome: "Colaboradores monetizados (Empresas)", unidade: "num", sentido: "min", alvos: [35, 185, 340, 500] },
  { id: "social", pilar: 1, nome: "Programas Social (acumulado)", unidade: "num", sentido: "min", alvos: [1, 3, 4, 6] },
  { id: "margem", pilar: 1, nome: "Margem bruta", unidade: "pct", sentido: "min", alvos: [70, 70, 70, 70] },
  { id: "churn_aut", pilar: 1, nome: "Churn mensal autônomos", unidade: "pct", sentido: "max", alvos: [5, 5, 5, 5] },
  { id: "churn_cli", pilar: 1, nome: "Churn mensal clínicas", unidade: "pct", sentido: "max", alvos: [2, 2, 2, 2] },
  { id: "pacientes_mes", pilar: 2, nome: "Novos pacientes por mês (1ª sessão atribuível)", unidade: "num", sentido: "min", alvos: [10, null, null, 60], nota: "Março: 10. Dezembro: 60/mês. Meta do ano: 330 pacientes únicos." },
  { id: "participantes", pilar: 2, nome: "Psicólogos participantes recebendo pacientes", unidade: "num", sentido: "min", alvos: [null, null, null, 60] },
  { id: "alunos", pilar: 2, nome: "Alunos cadastrados (universidades)", unidade: "num", sentido: "min", alvos: [15, 40, 100, 200] },
  { id: "care", pilar: 2, nome: "Usuários cadastrados no Care", unidade: "num", sentido: "min", alvos: [null, null, null, 500], nota: "Care começa em junho. 150 ativos/mês e 25 pacientes atribuíveis até dezembro." },
  { id: "diretorio", pilar: 4, nome: "Psicólogos no diretório", unidade: "num", sentido: "min", alvos: [80, null, null, 250] },
  { id: "influenciadores", pilar: 4, nome: "Influenciadores ativos", unidade: "num", sentido: "min", alvos: [2, null, null, 10] },
  { id: "parcerias", pilar: 4, nome: "Parcerias comerciais ativas", unidade: "num", sentido: "min", alvos: [1, 2, 3, 5] },
  { id: "universidades", pilar: 4, nome: "Universidades parceiras", unidade: "num", sentido: "min", alvos: [null, null, null, 5] },
  { id: "sla", pilar: 5, nome: "Chamados com 1ª resposta em até 2h úteis", unidade: "pct", sentido: "min", alvos: [null, null, null, null], nota: "Meta aprovada: 2 horas úteis. O percentual-alvo não consta no doc." },
];

export const INICIATIVAS: IniciativaDef[] = [
  { id: "cdh", pilar: 3, trimestre: 1, titulo: "Entregar o escopo contratado do CDH e corrigir os fluxos", responsavel: "Felipe Augusto", prazo: "Janeiro" },
  { id: "wpp-jessica", pilar: 3, trimestre: 1, titulo: "Colocar o WhatsApp da Jéssica em funcionamento e validar o uso", responsavel: "Felipe Augusto", prazo: "Janeiro" },
  { id: "vera", pilar: 1, trimestre: 1, titulo: "Lançar os combos da Vera Martins com link/cupom rastreável", responsavel: "Felipe Dalpra", prazo: "Janeiro" },
  { id: "thrive", pilar: 4, trimestre: 1, titulo: "Primeiro teste de venda combinada com a Trive", responsavel: "Felipe Dalpra", prazo: "Janeiro" },
  { id: "captacao-manual", pilar: 2, trimestre: 1, titulo: "Captação manual de pacientes: panfletagem, professores, rede e SEO do diretório", responsavel: "Felipe Dalpra e Cássio", prazo: "Janeiro a março" },
  { id: "churn-risco", pilar: 1, trimestre: 1, titulo: "Apoiar os psicólogos em risco de churn (Pietro, Mirelle, Natane, Maria, Ana Cristina)", responsavel: "Felipe Dalpra", prazo: "Janeiro" },
  { id: "instituto-prep", pilar: 4, trimestre: 1, titulo: "Preparar a inserção nos programas do Instituto (executa só após formalização do Danilo e aporte)", responsavel: "Danilo", prazo: "Janeiro" },
  { id: "danilo-formal", pilar: 5, trimestre: 1, titulo: "Formalizar a entrada do Danilo e o aporte de R$ 20 mil", responsavel: "Sócios", prazo: "Janeiro" },
  { id: "webinar-1", pilar: 4, trimestre: 1, titulo: "Webinars mensais com o Instituto (3 acumulados até março)", responsavel: "Felipe Dalpra", prazo: "Janeiro a março" },
  { id: "empresas-1", pilar: 1, trimestre: 1, titulo: "Fechar o primeiro cliente de Empresas (empresa pequena da rede do Danilo) e operar o piloto", responsavel: "Felipe Dalpra e Danilo", prazo: "Fevereiro" },
  { id: "social-1", pilar: 1, trimestre: 1, titulo: "Primeiro evento Synapsa Social (R$ 2.000, receita em março)", responsavel: "Danilo e Felipe Augusto", prazo: "Fevereiro a março" },
  { id: "universidades", pilar: 2, trimestre: 1, titulo: "Iniciar os pilotos com 2 universidades e cadastrar 15 alunos", responsavel: "Cássio e Danilo", prazo: "Março" },
  { id: "influenciador-2", pilar: 4, trimestre: 1, titulo: "Ativar o segundo influenciador", responsavel: "Felipe Dalpra", prazo: "Março" },
  { id: "prontidao", pilar: 3, trimestre: 1, titulo: "Prontidão para escalar clínicas: WhatsApp replicável, Lyra confiável, financeiro fidedigno", responsavel: "Felipe Augusto", prazo: "Março" },
  { id: "care-escopo", pilar: 3, trimestre: 1, titulo: "Fechar o escopo mínimo e o cronograma do Care para junho", responsavel: "Felipe Augusto e Cássio", prazo: "Março" },
  { id: "prolabore", pilar: 5, trimestre: 1, titulo: "Decidir pró-labore (até R$ 500 por sócio) e dedicação integral do CTO e da direção clínica", responsavel: "Sócios", prazo: "Março" },
  { id: "pilar3", pilar: 3, trimestre: 1, titulo: "Entregar o Pilar 3 (produto e inovação) e o plano da área Tecnologia", responsavel: "Felipe Augusto", prazo: "Janeiro" },
  { id: "area-clinica", pilar: 3, trimestre: 1, titulo: "Detalhar o plano e os indicadores da área Clínica", responsavel: "Cássio", prazo: "Janeiro" },
  { id: "revisao-q1", pilar: 5, trimestre: 1, titulo: "Revisão do Q1 e detalhamento do Q2", responsavel: "Sócios", prazo: "Fim de março" },
];

export const RISCOS: RiscoDef[] = [
  { id: "caixa", risco: "Receita e caixa abaixo do previsto", responsavel: "Felipe Dalpra", sinal: "MRR abaixo da meta do mês; caixa abaixo da reserva mínima", mitigacao: "Usar o conservador como base de caixa; segurar gastos; reavaliar pró-labore" },
  { id: "retencao", risco: "Baixa retenção e adoção dos clientes", responsavel: "Felipe Dalpra", sinal: "Queda de login e de uso; cancelamento", mitigacao: "Onboarding humano, acompanhamento no CRM, comunidade semanal" },
  { id: "tecnologia", risco: "Instabilidade, segurança e custo de tecnologia", responsavel: "Felipe Augusto", sinal: "Erros recorrentes, chamados críticos, custo de infraestrutura subindo", mitigacao: "Confiabilidade antes de funcionalidade; testes de carga; revisão de custos" },
  { id: "clinico", risco: "Inadequação clínica e baixa confiabilidade dos fluxos", responsavel: "Cássio", sinal: "Reclamação de clínica ou psicólogo sobre fluxo ou conteúdo", mitigacao: "Validação clínica antes de liberar; supervisão humana nas ações sensíveis da IA" },
  { id: "instituto", risco: "Dependência da formalização e da distribuição do Instituto", responsavel: "Felipe Dalpra e Danilo", sinal: "Atraso na assinatura do Danilo ou no aporte; poucos cadastros vindos do Instituto", mitigacao: "Formalizar cedo; diversificar canais (influenciadores, parcerias, outbound)" },
];

export const STATUS = ["a_fazer", "andamento", "feito", "bloqueado"] as const;
type Status = (typeof STATUS)[number];
const CHAVE = "estrategia27";

interface Guardado { atuais: Record<string, { valor: number; em: number }>; status: Record<string, { status: Status; nota?: string; em: number }>; riscos: Record<string, { nivel: "baixo" | "medio" | "alto"; em: number }> }
const VAZIO: Guardado = { atuais: {}, status: {}, riscos: {} };

function ler(db: Db): Guardado {
  const a = row<{ valor: string }>(db, "select valor from fin_config where chave = ?", CHAVE);
  if (!a?.valor) return { atuais: {}, status: {}, riscos: {} };
  try { return { ...VAZIO, ...JSON.parse(a.valor) }; } catch { return { atuais: {}, status: {}, riscos: {} }; }
}
function gravar(db: Db, g: Guardado) {
  run(db, "insert into fin_config (chave, valor) values (?, ?) on conflict(chave) do update set valor = excluded.valor", CHAVE, JSON.stringify(g));
}

/** Trimestre de 2027 em andamento (1 a 4). Antes de 2027 devolve 1, para mostrar o que vem pela frente. */
export function trimestreAtual(agora: number): { q: number; antes: boolean } {
  const d = new Date(agora - 3 * 3600_000);
  if (d.getUTCFullYear() < 2027) return { q: 1, antes: true };
  if (d.getUTCFullYear() > 2027) return { q: 4, antes: false };
  return { q: Math.floor(d.getUTCMonth() / 3) + 1, antes: false };
}

export function estrategia27Painel(db: Db, agora: number) {
  const g = ler(db);
  const { q, antes } = trimestreAtual(agora);
  let mrr: number | null = null;
  try { mrr = Number((finPainel(db, agora) as { kpis?: { mrr?: number } }).kpis?.mrr ?? null); if (!Number.isFinite(mrr)) mrr = null; } catch { mrr = null; }
  const kpis = KPIS.map((k) => {
    const manual = g.atuais[k.id];
    const atual = k.auto === "mrr" ? mrr : manual?.valor ?? null;
    const alvo = k.alvos[q - 1] ?? null;
    let progresso: number | null = null;
    if (atual !== null && alvo !== null && alvo > 0) progresso = k.sentido === "min" ? Math.min(1.5, atual / alvo) : Math.min(1.5, alvo / Math.max(atual, 0.0001));
    return { ...k, atual, alvo, progresso, fonte: k.auto ? "Brain" : "manual", atualizadoEm: k.auto ? agora : manual?.em ?? null };
  });
  const iniciativas = INICIATIVAS.map((i) => ({ ...i, status: g.status[i.id]?.status ?? ("a_fazer" as Status), nota: g.status[i.id]?.nota ?? "" }));
  const riscos = RISCOS.map((r) => ({ ...r, nivel: g.riscos[r.id]?.nivel ?? "medio" }));
  const feitas = iniciativas.filter((i) => i.status === "feito").length;
  return {
    trimestre: q, antesDe2027: antes,
    anual: {
      conservador: { autonomos: 80, clinicas: 15, colaboradores: 200, social: 2, mrr: 13570, faturamento: 99757 },
      realista: { autonomos: 120, clinicas: 25, colaboradores: 500, social: 6, mrr: 23000, faturamento: 161308 },
      ambicioso: { autonomos: 250, clinicas: 50, colaboradores: 1000, social: 8, mrr: 47250, faturamento: 330677 },
    },
    kpis, iniciativas, riscos, resumo: { iniciativas: iniciativas.length, feitas },
    fonte: "Planejamento Estratégico 2027, v0.15 (21/12/2026). Metas do cenário realista.",
  };
}

export function estrategia27Salvar(db: Db, agora: number, corpo: unknown) {
  const b = (corpo ?? {}) as Record<string, any>;
  const g = ler(db);
  if (b.kpi) {
    const k = KPIS.find((x) => x.id === b.kpi.id);
    if (!k || k.auto) throw new BrainError("invalid", "Esse indicador não é preenchido à mão.");
    if (b.kpi.valor === null || b.kpi.valor === "") delete g.atuais[k.id];
    else {
      const v = Number(b.kpi.valor);
      if (!Number.isFinite(v) || v < 0 || v > 100_000_000) throw new BrainError("invalid", "Valor inválido.");
      g.atuais[k.id] = { valor: v, em: agora };
    }
  } else if (b.iniciativa) {
    const i = INICIATIVAS.find((x) => x.id === b.iniciativa.id);
    if (!i) throw new BrainError("not_found", "Iniciativa não encontrada.");
    if (!(STATUS as readonly string[]).includes(b.iniciativa.status)) throw new BrainError("invalid", "Status inválido.");
    g.status[i.id] = { status: b.iniciativa.status, nota: String(b.iniciativa.nota ?? "").slice(0, 300), em: agora };
  } else if (b.risco) {
    const r = RISCOS.find((x) => x.id === b.risco.id);
    if (!r || !["baixo", "medio", "alto"].includes(b.risco.nivel)) throw new BrainError("invalid", "Risco inválido.");
    g.riscos[r.id] = { nivel: b.risco.nivel, em: agora };
  } else throw new BrainError("invalid", "Nada para salvar.");
  gravar(db, g);
  return estrategia27Painel(db, agora);
}

/** Resumo curto para o Jarvis: onde a empresa está contra a meta do trimestre e o que está em aberto. */
export function estrategia27Resumo(db: Db, agora: number): string {
  const p = estrategia27Painel(db, agora);
  const linhas = p.kpis.filter((k) => k.alvo !== null).slice(0, 8).map((k) => `${k.nome}: ${k.atual ?? "sem dado"} de ${k.alvo}`);
  const abertas = p.iniciativas.filter((i) => i.status !== "feito").length;
  return `Plano 2027 (${p.antesDe2027 ? "ainda não começou; metas do Q1" : `Q${p.trimestre}`}): ${linhas.join("; ")}. Iniciativas do Q1: ${p.resumo.feitas} de ${p.resumo.iniciativas} feitas, ${abertas} em aberto. Detalhes no ponto "Planejamento 2027" do mapa.`;
}
