// Reuniões: o que foi dito nas reuniões (resumo, transcrição opcional) e o que sai delas (tarefas, ideias, decisões, dúvidas).
// Os itens chegam como PROPOSTA. Só viram tarefa no Planejamento ou ponto no Mapa quando o Felipe aprova.
import { BrainError, brtDay, type Brain } from "./brain";
import { row, rows, run } from "./sql";
import { planAcao } from "./planejamento";
import { mapaAtualizar } from "./mapa";

export const TIPOS_REUNIAO = ["cliente", "parceiro", "equipe", "psicologa", "investidor", "outro"] as const;
export const TIPOS_ITEM = ["tarefa", "implementacao", "ideia", "estrategia", "decisao", "duvida"] as const;
type TipoItem = (typeof TIPOS_ITEM)[number];
const STATUS_ITEM = new Set(["proposto", "aprovado", "descartado"]);

type Reu = { id: string; titulo: string; em: string; duracao_s: number; participantes: string; tipo: string; cliente: string; resumo: string; transcricao: string | null; url: string; criado_em: number; atualizado_em: number };
type It = { id: string; reuniao_id: string; tipo: string; texto: string; responsavel: string; status: string; destino: string; criado_em: number };

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const texto = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(16); };
const dia = (iso: string) => (iso.length >= 10 ? iso.slice(0, 10) : iso);
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export interface ItemReuniao { id: string; reuniaoId: string; tipo: string; texto: string; responsavel: string; status: string; destino: string; /** Estágio legível: aguardando, descartado, no Mapa, ou o andamento da tarefa no Planejamento. */ etapa?: string }
export interface Reuniao { id: string; titulo: string; em: string; duracaoMin: number; participantes: string[]; tipo: string; cliente: string; resumo: string; temTranscricao: boolean; url: string; itens: ItemReuniao[] }
const item = (i: It): ItemReuniao => ({ id: i.id, reuniaoId: i.reuniao_id, tipo: i.tipo, texto: i.texto, responsavel: i.responsavel, status: i.status, destino: i.destino });
const lista = (v: string): string[] => { try { const a = JSON.parse(v); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
const montar = (r: Reu, its: It[]): Reuniao => ({ id: r.id, titulo: r.titulo, em: r.em, duracaoMin: Math.round(r.duracao_s / 60), participantes: lista(r.participantes), tipo: r.tipo, cliente: r.cliente, resumo: r.resumo, temTranscricao: !!r.transcricao, url: r.url, itens: its.filter((i) => i.reuniao_id === r.id).map(item) });

export interface ReunioesPainel { reunioes: Reuniao[]; propostas: (ItemReuniao & { reuniao: string; em: string })[]; resumo: { reunioes: number; semana: number; paraAprovar: number; aprovados: number }; tipos: readonly string[] }

export function reunioesPainel(brain: Brain, f: { tipo?: string; busca?: string } = {}): ReunioesPainel {
  const todas = rows<Reu>(brain.db, "select id, titulo, em, duracao_s, participantes, tipo, cliente, resumo, null as transcricao, url, criado_em, atualizado_em from reunioes order by em desc");
  const tem = new Set(rows<{ id: string }>(brain.db, "select id from reunioes where transcricao is not null and transcricao != ''").map((r) => r.id));
  const its = rows<It>(brain.db, "select * from reuniao_itens order by criado_em, id");
  const q = semAcento(texto(f.busca, 100));
  const filtradas = todas.filter((r) => (!f.tipo || r.tipo === f.tipo) && (!q || semAcento(`${r.titulo} ${r.cliente} ${r.participantes} ${r.resumo}`).includes(q)));
  const plano = new Map(rows<{ id: string; status: string }>(brain.db, "select id, status from plan_itens").map((p) => [p.id, p.status]));
  const etapa = (i: ItemReuniao): ItemReuniao => {
    if (i.status === "proposto") return { ...i, etapa: "aguardando" };
    if (i.status === "descartado") return { ...i, etapa: "descartado" };
    if (i.destino.startsWith("plan:")) { const st = plano.get(i.destino.slice(5)); return { ...i, etapa: st === "concluida" ? "concluída" : st === "andamento" ? "em andamento" : st ? "na fila" : "removida do Planejamento" }; }
    return { ...i, etapa: i.destino.startsWith("mapa:") ? "no Mapa" : "aprovado" };
  };
  const reunioes = filtradas.slice(0, 200).map((r) => { const m = { ...montar(r, its), temTranscricao: tem.has(r.id) }; return { ...m, itens: m.itens.map(etapa) }; });
  const nome = new Map(todas.map((r) => [r.id, r]));
  const propostas = its.filter((i) => i.status === "proposto" && nome.has(i.reuniao_id)).map((i) => ({ ...item(i), reuniao: nome.get(i.reuniao_id)!.titulo, em: nome.get(i.reuniao_id)!.em })).sort((a, b) => b.em.localeCompare(a.em));
  const hoje = brtDay(brain.clock()), corte = new Date(Date.parse(`${hoje}T12:00:00Z`) - 6 * 864e5).toISOString().slice(0, 10);
  return { reunioes, propostas, resumo: { reunioes: todas.length, semana: todas.filter((r) => dia(r.em) >= corte).length, paraAprovar: propostas.length, aprovados: its.filter((i) => i.status === "aprovado").length }, tipos: TIPOS_REUNIAO };
}

export function reuniaoDetalhe(brain: Brain, id: string): Reuniao & { transcricao: string } {
  const r = row<Reu>(brain.db, "select * from reunioes where id = ?", id);
  if (!r) throw new BrainError("not_found", "Reunião não encontrada.");
  return { ...montar(r, rows<It>(brain.db, "select * from reuniao_itens where reuniao_id = ? order by criado_em, id", id)), transcricao: r.transcricao ?? "" };
}

/** Recebe reuniões (de quem leu o Tactiq). Reenviar a mesma reunião atualiza o resumo sem mexer no que você já aprovou. */
export function reunioesIngerir(brain: Brain, body: Record<string, unknown>): { novas: number; atualizadas: number; itensNovos: number } {
  const lote = Array.isArray(body.reunioes) ? body.reunioes : [];
  if (!lote.length) throw new BrainError("invalid", "Nenhuma reunião no envio.");
  if (lote.length > 25) throw new BrainError("invalid", "Mande até 25 reuniões por vez.");
  const agora = brain.clock();
  let novas = 0, atualizadas = 0, itensNovos = 0;
  for (const bruto of lote) {
    const r = (bruto ?? {}) as Record<string, unknown>;
    const id = texto(r.id, 80), titulo = texto(r.titulo, 200), em = texto(r.em, 40);
    if (!id || !titulo || !/^\d{4}-\d{2}-\d{2}/.test(em)) throw new BrainError("invalid", "Cada reunião precisa de id, título e data (AAAA-MM-DD).");
    const tipo = (TIPOS_REUNIAO as readonly string[]).includes(String(r.tipo)) ? String(r.tipo) : "outro";
    const parts = JSON.stringify((Array.isArray(r.participantes) ? r.participantes : []).map((p) => texto(p, 80)).filter(Boolean).slice(0, 40));
    const resumo = texto(r.resumo, 20_000), transc = r.transcricao ? texto(r.transcricao, 250_000) : null;
    const ja = row<{ id: string }>(brain.db, "select id from reunioes where id = ?", id);
    if (ja) {
      run(brain.db, "update reunioes set titulo = ?, em = ?, duracao_s = ?, participantes = ?, tipo = ?, cliente = case when ? != '' then ? else cliente end, resumo = case when ? != '' then ? else resumo end, transcricao = coalesce(?, transcricao), url = ?, atualizado_em = ? where id = ?",
        titulo, em, Math.max(0, Number(r.duracaoSegundos) | 0), parts, tipo, texto(r.cliente, 80), texto(r.cliente, 80), resumo, resumo, transc, texto(r.url, 400), agora, id);
      atualizadas++;
    } else {
      run(brain.db, "insert into reunioes (id, titulo, em, duracao_s, participantes, tipo, cliente, resumo, transcricao, url, criado_em, atualizado_em) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        id, titulo, em, Math.max(0, Number(r.duracaoSegundos) | 0), parts, tipo, texto(r.cliente, 80), resumo, transc, texto(r.url, 400), agora, agora);
      novas++;
    }
    for (const b of Array.isArray(r.itens) ? r.itens.slice(0, 60) : []) {
      const it = (b ?? {}) as Record<string, unknown>;
      const t = texto(it.texto, 500);
      const ti = (TIPOS_ITEM as readonly string[]).includes(String(it.tipo)) ? String(it.tipo) : "tarefa";
      if (!t) continue;
      const iid = `${id}-${hash(`${ti}|${semAcento(t)}`)}`;
      if (row(brain.db, "select 1 as x from reuniao_itens where id = ?", iid)) continue;
      run(brain.db, "insert into reuniao_itens (id, reuniao_id, tipo, texto, responsavel, status, destino, criado_em) values (?, ?, ?, ?, ?, 'proposto', '', ?)", iid, id, ti, t, texto(it.responsavel, 60), agora);
      itensNovos++;
    }
  }
  brain.audit("sistema", "reunioes_ingeridas", `${novas} novas, ${atualizadas} atualizadas`, { itensNovos });
  brain.emit("change");
  return { novas, atualizadas, itensNovos };
}

function noDoCliente(brain: Brain, cliente: string): number | null {
  const c = semAcento(cliente).trim();
  if (!c) return null;
  const nos = rows<{ id: number; titulo: string }>(brain.db, "select id, titulo from mapa_nos order by id");
  return nos.find((n) => semAcento(n.titulo) === c)?.id ?? nos.find((n) => semAcento(n.titulo).includes(c) || c.includes(semAcento(n.titulo)))?.id ?? null;
}

function aprovar(brain: Brain, i: It): string {
  const r = row<Reu>(brain.db, "select id, titulo, em, cliente from reunioes where id = ?", i.reuniao_id);
  const quando = r ? br(dia(r.em)) : "";
  const origem = r ? `${r.titulo}, ${quando}` : "reunião";
  if (i.tipo === "tarefa" || i.tipo === "implementacao") {
    const p = planAcao(brain, { acao: "criar", tipo: "tarefa", titulo: `${i.tipo === "implementacao" ? "Implementar: " : ""}${i.texto}`.slice(0, 300), responsavel: i.responsavel });
    return `plan:${p.tarefas[p.tarefas.length - 1]?.id ?? ""}`;
  }
  const alvo = r ? noDoCliente(brain, r.cliente) : null;
  const linha = `(${quando}) ${i.tipo === "duvida" ? "Em aberto" : i.tipo === "decisao" ? "Decisão" : i.tipo === "ideia" ? "Ideia" : "Estratégia"}: ${i.texto} [reunião: ${origem}]`;
  if (alvo) { mapaAtualizar(brain, { op: "acrescentar", id: alvo, texto: linha }); return `mapa:${alvo}`; }
  const tipoNo = i.tipo === "duvida" ? "desafio" : i.tipo === "ideia" ? "ideia" : "estrategia";
  mapaAtualizar(brain, { op: "criar", titulo: i.texto.slice(0, 80), tipo: tipoNo, notas: linha });
  const novo = row<{ id: number }>(brain.db, "select max(id) as id from mapa_nos")!.id;
  return `mapa:${novo}`;
}

export function reunioesAcao(brain: Brain, body: Record<string, unknown>): ReunioesPainel | { ok: true } | ReturnType<typeof reunioesIngerir> {
  const acao = String(body.acao ?? "");
  const item1 = () => { const i = row<It>(brain.db, "select * from reuniao_itens where id = ?", String(body.id ?? "")); if (!i) throw new BrainError("not_found", "Item não encontrado."); return i; };
  if (acao === "ingerir") return reunioesIngerir(brain, body);
  if (acao === "item_status") {
    const i = item1(), st = String(body.status);
    if (!STATUS_ITEM.has(st)) throw new BrainError("invalid", "Status inválido.");
    if (st === "aprovado" && i.status !== "aprovado") {
      const destino = aprovar(brain, i);
      run(brain.db, "update reuniao_itens set status = 'aprovado', destino = ? where id = ?", destino, i.id);
      brain.audit("voce", "reuniao_item_aprovado", i.texto.slice(0, 120), { destino });
    } else if (st !== "aprovado") run(brain.db, "update reuniao_itens set status = ? where id = ?", st, i.id);
  } else if (acao === "item_editar") {
    const i = item1();
    if (i.status !== "proposto") throw new BrainError("invalid", "Só dá para editar item ainda não aprovado.");
    const t = body.texto !== undefined ? texto(body.texto, 500) : i.texto;
    if (!t) throw new BrainError("invalid", "O texto não pode ficar vazio.");
    const ti = body.tipo !== undefined ? String(body.tipo) : i.tipo;
    if (!(TIPOS_ITEM as readonly string[]).includes(ti)) throw new BrainError("invalid", "Tipo inválido.");
    run(brain.db, "update reuniao_itens set texto = ?, tipo = ?, responsavel = ? where id = ?", t, ti, body.responsavel !== undefined ? texto(body.responsavel, 60) : i.responsavel, i.id);
  } else if (acao === "editar") {
    const r = row<Reu>(brain.db, "select * from reunioes where id = ?", String(body.id ?? ""));
    if (!r) throw new BrainError("not_found", "Reunião não encontrada.");
    const tipo = body.tipo !== undefined ? String(body.tipo) : r.tipo;
    if (!(TIPOS_REUNIAO as readonly string[]).includes(tipo)) throw new BrainError("invalid", "Tipo inválido.");
    run(brain.db, "update reunioes set tipo = ?, cliente = ? where id = ?", tipo, body.cliente !== undefined ? texto(body.cliente, 80) : r.cliente, r.id);
  } else if (acao === "remover") {
    const id = String(body.id ?? "");
    run(brain.db, "delete from reuniao_itens where reuniao_id = ?", id);
    run(brain.db, "delete from reunioes where id = ?", id);
    brain.audit("voce", "reuniao_removida", id);
  } else throw new BrainError("invalid", "Ação desconhecida.");
  brain.emit("change");
  return reunioesPainel(brain);
}

/** Índice curto que o Jarvis carrega em toda conversa. */
export function reunioesResumo(brain: Brain): string {
  const rs = rows<{ titulo: string; em: string; cliente: string }>(brain.db, "select titulo, em, cliente from reunioes order by em desc limit 8");
  return rs.length ? rs.map((r) => `${br(dia(r.em))} ${r.cliente ? `${r.cliente}: ` : ""}${r.titulo}`).join("; ") : "nenhuma ainda";
}

/** Para o Jarvis: busca por texto (título, participantes, resumo, transcrição) ou as mais recentes, com os itens ainda abertos. */
export function verReunioes(brain: Brain, i: { busca?: unknown; id?: unknown }) {
  const its = rows<It>(brain.db, "select * from reuniao_itens");
  const monta = (r: Reu, completo: boolean) => ({ id: r.id, data: dia(r.em), titulo: r.titulo, tipo: r.tipo, cliente: r.cliente || undefined, participantes: lista(r.participantes), duracao_min: Math.round(r.duracao_s / 60), resumo: completo ? r.resumo : r.resumo.slice(0, 600), itens: its.filter((x) => x.reuniao_id === r.id && x.status !== "descartado").map((x) => ({ tipo: x.tipo, texto: x.texto, responsavel: x.responsavel || undefined, situacao: x.status === "aprovado" ? "aprovado" : "aguardando aprovação" })), link: r.url });
  const id = texto(i.id, 80);
  if (id) { const r = row<Reu>(brain.db, "select * from reunioes where id = ?", id); return r ? { reunioes: [monta(r, true)] } : { aviso: "Reunião não encontrada." }; }
  const q = semAcento(texto(i.busca, 100));
  const todas = rows<Reu>(brain.db, "select * from reunioes order by em desc");
  const achadas = (q ? todas.filter((r) => semAcento(`${r.titulo} ${r.cliente} ${r.participantes} ${r.resumo} ${r.transcricao ?? ""}`).includes(q)) : todas).slice(0, q ? 6 : 10);
  if (!achadas.length) return { aviso: q ? "Nenhuma reunião bate com essa busca." : "Ainda não há reuniões no Brain." };
  return { total: todas.length, reunioes: achadas.map((r) => monta(r, achadas.length <= 2)) };
}
