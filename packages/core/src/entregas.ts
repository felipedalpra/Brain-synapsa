// Entregas: acompanhamento dos projetos dos clientes (marcos tirados do contrato, estágio, dias úteis até o prazo, dinheiro ligado ao marco).
// O relógio do prazo pode ser pausado quando o atraso é do cliente (ex.: falta acesso ou material): os dias de pausa somam ao limite.
import { BrainError, brtDay, type Brain } from "./brain";
import { row, rows, run } from "./sql";

const DAY = 86_400_000;
export type EntStatus = "andamento" | "entregue";
export type MarcoStatus = "pendente" | "andamento" | "concluido";
const MARCO = new Set<MarcoStatus>(["pendente", "andamento", "concluido"]);

/** Feriados nacionais (o atendimento dos contratos é seg–sex, exceto feriados nacionais). */
const FERIADOS = new Set([
  "2026-04-03", "2026-04-21", "2026-05-01", "2026-09-07", "2026-10-12", "2026-11-02", "2026-11-15", "2026-11-20", "2026-12-25",
  "2027-01-01", "2027-03-26", "2027-04-21", "2027-05-01", "2027-09-07", "2027-10-12", "2027-11-02", "2027-11-15", "2027-11-20", "2027-12-25",
]);
const soma = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export function ehUtil(d: string): boolean {
  const w = new Date(`${d}T12:00:00Z`).getUTCDay();
  return w !== 0 && w !== 6 && !FERIADOS.has(d);
}
/** Data que está `n` dias úteis depois de `d` (o dia `d` não conta). */
export function somaUteis(d: string, n: number): string {
  let x = d, f = Math.max(0, Math.trunc(n));
  while (f > 0) { x = soma(x, 1); if (ehUtil(x)) f--; }
  return x;
}
/** Dias úteis de `de` até `ate` (de fora, ate dentro). Negativo quando `ate` já passou. */
export function diasUteis(de: string, ate: string): number {
  if (de === ate) return 0;
  const sinal = ate > de ? 1 : -1;
  let [a, b] = sinal === 1 ? [de, ate] : [ate, de];
  let n = 0;
  while (a < b) { a = soma(a, 1); if (ehUtil(a)) n++; }
  return n * sinal;
}

type Proj = { id: string; cliente: string; nome: string; status: EntStatus; contrato_em: string | null; inicio: string | null; prazo_uteis: number | null; pausa_desde: string | null; pausa_uteis: number; mensal: number | null; notas: string; ordem: number; criado_em: number; entregue_em: string | null };
type Marc = { id: string; projeto_id: string; titulo: string; prazo: string | null; status: MarcoStatus; concluido_em: string | null; valor: number | null; valor_rotulo: string; fonte: string; ordem: number };

export interface Marco { id: string; titulo: string; prazo: string | null; status: MarcoStatus; concluidoEm: string | null; valor: number | null; valorRotulo: string; fonte: string; diasParaPrazo: number | null; atrasado: boolean }
export interface Projeto {
  id: string; cliente: string; nome: string; status: EntStatus; contratoEm: string | null; inicio: string | null; prazoUteis: number | null;
  limite: string | null; diasRestantes: number | null; situacao: "entregue" | "atrasado" | "atencao" | "ok" | "sem_prazo"; pausadoDesde: string | null; pausaUteis: number;
  mensal: number | null; notas: string; estagio: string; progresso: { feitos: number; total: number }; aReceber: number; marcos: Marco[]; entregueEm: string | null;
}
export interface EntPainel { hoje: string; projetos: Projeto[]; resumo: { andamento: number; entregues: number; atencao: number; atrasados: number; aReceber: number } }

const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const dataOk = (v: unknown): string | null => { const s = String(v ?? "").trim(); if (!s) return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T12:00:00Z`))) throw new BrainError("invalid", "Data inválida (use AAAA-MM-DD)."); return s; };

function seed(brain: Brain): void {
  if (brain.policy<boolean>("ent_seed", false)) return;
  const agora = brain.clock();
  const proj = (id: string, cliente: string, nome: string, status: EntStatus, contrato: string, inicio: string | null, prazo: number | null, mensal: number, notas: string, ordem: number, entregue: string | null = null) =>
    run(brain.db, "insert or ignore into ent_projetos (id, cliente, nome, status, contrato_em, inicio, prazo_uteis, mensal, notas, ordem, criado_em, entregue_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, cliente, nome, status, contrato, inicio, prazo, mensal, notas, ordem, agora, entregue);
  let o = 0;
  const m = (p: string, titulo: string, prazo: string | null, status: MarcoStatus, fonte: string, valor: number | null = null, rotulo = "", feito: string | null = null) =>
    run(brain.db, "insert or ignore into ent_marcos (id, projeto_id, titulo, prazo, status, concluido_em, valor, valor_rotulo, fonte, ordem) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", `${p}-${++o}`, p, titulo, prazo, status, feito, valor, rotulo, fonte, o);

  proj("cdh", "CDH", "Implantação da Synapsa", "andamento", "2026-12-07", "2026-12-07", 60, 500, "O prazo de 60 dias úteis conta do recebimento de requisitos, materiais e acessos. Ajuste o início quando o último chegar.", 1);
  m("cdh", "Reuniões e escopo (etapa 1)", "2026-12-14", "andamento", "Anexo I, etapa 1");
  m("cdh", "Cronograma acordado com a clínica", "2026-12-14", "pendente", "Cláusula de prazos: até 5 dias úteis");
  m("cdh", "Site revitalizado", null, "pendente", "Anexo I");
  m("cdh", "Agenda integrada para até 10 perfis", null, "pendente", "Anexo I");
  m("cdh", "Formulário de triagem", null, "pendente", "Anexo I");
  m("cdh", "Agente de IA no WhatsApp", null, "pendente", "Anexo I");
  m("cdh", "Convênios, repasses e relatórios parametrizados", null, "pendente", "Anexo I");
  m("cdh", "Onboarding de uma sessão", null, "pendente", "Anexo I");
  m("cdh", "Testes e validação (etapa 3) e aceite em 10 dias úteis", null, "pendente", "Anexo I, etapa 3 (aceite tácito)", 500, "2ª parcela da implantação (R$ 500) vence após o aceite");
  m("cdh", "Ativação operacional e 1ª mensalidade (R$ 500/mês)", null, "pendente", "Mensalidade começa na ativação dos módulos básicos, antes do site e do agente");

  o = 0;
  proj("antera", "Antera", "Triagem de pacientes e gestão de repasses", "entregue", "2026-07-31", "2026-07-31", 20, 300, "Entregue (confirmado pelo Felipe). A data exata da entrega não está registrada.", 2);
  m("antera", "Triagem de pacientes", "2026-08-28", "concluido", "Cláusula 2.2");
  m("antera", "Gestão de repasses", "2026-08-28", "concluido", "Cláusula 2.1");
  m("antera", "Homologação (15 dias úteis) e aceite", null, "concluido", "Cláusula 15.7", 350, "2ª parcela da implementação (R$ 350) no aceite");

  o = 0;
  proj("jessica", "Clínica da Jéssica", "Onboarding do plano Clínica", "andamento", "2026-11-17", "2026-11-17", 10, 230, "Sem desenvolvimento sob medida. Configuração e treinamento em 1 a 2 semanas depois da assinatura, do pagamento e dos acessos.", 3);
  m("jessica", "WhatsApp conectado com o agente de IA", null, "pendente", "Escopo do contrato", 115, "2ª metade do Pix (R$ 115) depois da ativação e validação do WhatsApp");
  m("jessica", "CRM/kanban e agenda configurados", null, "pendente", "Escopo do contrato");
  m("jessica", "Treinamento", null, "pendente", "Escopo do contrato");
  brain.setPolicy("ent_seed", true);
}

function montar(brain: Brain, p: Proj, hoje: string): Projeto {
  const ms = rows<Marc>(brain.db, "select * from ent_marcos where projeto_id = ? order by ordem", p.id);
  const pausaAtual = p.pausa_desde ? Math.max(0, diasUteis(p.pausa_desde, hoje)) : 0;
  const limite = p.inicio && p.prazo_uteis != null ? somaUteis(p.inicio, p.prazo_uteis + p.pausa_uteis + pausaAtual) : null;
  const diasRestantes = limite && p.status !== "entregue" ? diasUteis(hoje, limite) : null;
  const marcos: Marco[] = ms.map((x) => ({ id: x.id, titulo: x.titulo, prazo: x.prazo, status: x.status, concluidoEm: x.concluido_em, valor: x.valor, valorRotulo: x.valor_rotulo, fonte: x.fonte, diasParaPrazo: x.prazo && x.status !== "concluido" ? diasUteis(hoje, x.prazo) : null, atrasado: !!x.prazo && x.status !== "concluido" && x.prazo < hoje }));
  const feitos = ms.filter((x) => x.status === "concluido").length;
  const prox = ms.find((x) => x.status !== "concluido");
  const situacao: Projeto["situacao"] = p.status === "entregue" ? "entregue" : diasRestantes == null ? "sem_prazo" : diasRestantes < 0 ? "atrasado" : diasRestantes <= 5 ? "atencao" : "ok";
  return {
    id: p.id, cliente: p.cliente, nome: p.nome, status: p.status, contratoEm: p.contrato_em, inicio: p.inicio, prazoUteis: p.prazo_uteis, limite, diasRestantes, situacao,
    pausadoDesde: p.pausa_desde, pausaUteis: p.pausa_uteis + pausaAtual, mensal: p.mensal, notas: p.notas, estagio: p.status === "entregue" ? "Entregue" : prox ? prox.titulo : "Tudo concluído: falta marcar como entregue",
    progresso: { feitos, total: ms.length }, aReceber: p.status === "entregue" ? 0 : ms.filter((x) => x.status !== "concluido" && x.valor).reduce((s, x) => s + (x.valor ?? 0), 0), marcos, entregueEm: p.entregue_em,
  };
}

export function entPainel(brain: Brain): EntPainel {
  seed(brain);
  const hoje = brtDay(brain.clock());
  const projetos = rows<Proj>(brain.db, "select * from ent_projetos order by (status = 'entregue'), ordem, criado_em").map((p) => montar(brain, p, hoje));
  const ativos = projetos.filter((p) => p.status === "andamento");
  return { hoje, projetos, resumo: { andamento: ativos.length, entregues: projetos.length - ativos.length, atencao: ativos.filter((p) => p.situacao === "atencao").length, atrasados: ativos.filter((p) => p.situacao === "atrasado").length, aReceber: ativos.reduce((s, p) => s + p.aReceber, 0) } };
}

function proj(brain: Brain, id: unknown): Proj {
  const p = row<Proj>(brain.db, "select * from ent_projetos where id = ?", String(id ?? ""));
  if (!p) throw new BrainError("not_found", "Projeto não encontrado.");
  return p;
}
function marco(brain: Brain, id: unknown): Marc {
  const m = row<Marc>(brain.db, "select * from ent_marcos where id = ?", String(id ?? ""));
  if (!m) throw new BrainError("not_found", "Marco não encontrado.");
  return m;
}

export function entAcao(brain: Brain, body: Record<string, unknown>): EntPainel {
  seed(brain);
  const acao = String(body.acao ?? "");
  const agora = brain.clock(), hoje = brtDay(agora);
  if (acao === "marco_status") {
    const m = marco(brain, body.id);
    const st = String(body.status) as MarcoStatus;
    if (!MARCO.has(st)) throw new BrainError("invalid", "Status inválido.");
    run(brain.db, "update ent_marcos set status = ?, concluido_em = ? where id = ?", st, st === "concluido" ? hoje : null, m.id);
    brain.audit("voce", "ent_marco", m.id, { status: st });
  } else if (acao === "marco_editar") {
    const m = marco(brain, body.id);
    const titulo = body.titulo !== undefined ? texto(body.titulo, 200) : m.titulo;
    if (!titulo) throw new BrainError("invalid", "O título não pode ficar vazio.");
    run(brain.db, "update ent_marcos set titulo = ?, prazo = ? where id = ?", titulo, body.prazo !== undefined ? dataOk(body.prazo) : m.prazo, m.id);
  } else if (acao === "marco_criar") {
    const p = proj(brain, body.projeto);
    const titulo = texto(body.titulo, 200);
    if (!titulo) throw new BrainError("invalid", "Escreva o título do marco.");
    const ordem = (row<{ m: number | null }>(brain.db, "select max(ordem) as m from ent_marcos where projeto_id = ?", p.id)?.m ?? 0) + 1;
    run(brain.db, "insert into ent_marcos (id, projeto_id, titulo, prazo, status, valor, valor_rotulo, fonte, ordem) values (?, ?, ?, ?, 'pendente', null, '', 'Adicionado por você', ?)", crypto.randomUUID(), p.id, titulo, dataOk(body.prazo), ordem);
  } else if (acao === "marco_remover") {
    run(brain.db, "delete from ent_marcos where id = ?", marco(brain, body.id).id);
  } else if (acao === "inicio") {
    const p = proj(brain, body.projeto);
    run(brain.db, "update ent_projetos set inicio = ? where id = ?", dataOk(body.inicio), p.id);
    brain.audit("voce", "ent_inicio", p.id, { inicio: body.inicio });
  } else if (acao === "pausar") {
    const p = proj(brain, body.projeto);
    if (!p.pausa_desde) run(brain.db, "update ent_projetos set pausa_desde = ? where id = ?", hoje, p.id);
    brain.audit("voce", "ent_pausa", p.id);
  } else if (acao === "retomar") {
    const p = proj(brain, body.projeto);
    if (p.pausa_desde) run(brain.db, "update ent_projetos set pausa_uteis = pausa_uteis + ?, pausa_desde = null where id = ?", Math.max(0, diasUteis(p.pausa_desde, hoje)), p.id);
    brain.audit("voce", "ent_retomada", p.id);
  } else if (acao === "entregue" || acao === "reabrir") {
    const p = proj(brain, body.projeto);
    run(brain.db, "update ent_projetos set status = ?, entregue_em = ? where id = ?", acao === "entregue" ? "entregue" : "andamento", acao === "entregue" ? hoje : null, p.id);
    brain.audit("voce", acao === "entregue" ? "ent_entregue" : "ent_reaberto", p.id);
  } else if (acao !== "") throw new BrainError("invalid", "Ação desconhecida.");
  brain.emit("change");
  return entPainel(brain);
}
