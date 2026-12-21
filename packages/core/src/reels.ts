// Reels da semana: o Claude (tarefa agendada de domingo) lê o histórico aqui, escreve os reels novos com roteiro
// e entrega no Planejamento da semana seguinte. Nada se repete: o Brain confere os títulos contra todo o histórico.
import { BrainError, brtDay, type Brain } from "./brain";
import { revisarTexto } from "./instagram";
import { row, rows, run } from "./sql";
import { segundaDe } from "./planejamento";

export const CATEGORIAS = ["educação", "bastidores", "história", "conversão"] as const;
const DAY = 86_400_000;
const somaDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const MAX_ROTEIRO = 4000;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["de", "da", "do", "das", "dos", "a", "o", "as", "os", "e", "em", "no", "na", "um", "uma", "que", "por", "para", "com", "se", "voce", "seu", "sua", "nao", "mas", "como", "quando", "ou"]);
const palavras = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 2 && !STOP.has(w)));
/** Parecidos demais = mesmo reel com outras palavras. */
export function parecidos(a: string, b: string): boolean {
  if (norm(a) === norm(b)) return true;
  const x = palavras(a), y = palavras(b);
  if (x.size < 3 || y.size < 3) return false;
  let comum = 0;
  for (const w of x) if (y.has(w)) comum++;
  return comum / Math.min(x.size, y.size) >= 0.7;
}

interface Reel { semana: string; dia: number | null; titulo: string; categoria: string; publico: string; status: string }
const categoriaDe = (notas: string) => /^Categoria:\s*([^\n·|]+)/i.exec(notas)?.[1]?.trim().toLowerCase() ?? "";
/** Para quem o reel fala: B2B (psicólogos e clínicas) ou B2C (quem procura terapia). Sem a marca "Público:" na primeira linha, é B2B (todos os reels antigos eram). */
export const publicoDe = (notas: string): "b2b" | "b2c" => (/^[^\n]*Público:\s*B2C/i.test(notas) ? "b2c" : "b2b");

function historico(brain: Brain): Reel[] {
  return rows<{ semana: string; dia: number | null; titulo: string; notas: string; status: string }>(
    brain.db, "select semana, dia, titulo, notas, status from plan_itens where tipo = 'post' and pai is null and lower(formato) like 'reel%' order by semana desc, dia limit 400",
  ).map((r) => ({ semana: r.semana, dia: r.dia, titulo: r.titulo, categoria: categoriaDe(r.notas), publico: publicoDe(r.notas), status: r.status }));
}

/** Semana que o domingo planeja: a segunda-feira seguinte. */
export const proximaSemana = (brain: Brain): string => somaDias(segundaDe(brtDay(brain.clock())), 7);

export function reelsContexto(brain: Brain, semanaPedida?: string) {
  const semana = semanaPedida ? segundaDe(semanaPedida) : proximaSemana(brain);
  const h = historico(brain);
  const recentes = h.filter((r) => r.semana >= somaDias(semana, -28) && r.semana < semana);
  const porSemana = new Map<string, number>();
  for (const r of h) porSemana.set(r.semana, (porSemana.get(r.semana) ?? 0) + 1);
  const ultimas = [...porSemana.entries()].filter(([s]) => s < semana).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3).map(([, n]) => n);
  const tarefas = rows<{ titulo: string }>(brain.db, "select titulo from plan_itens where semana = ? and tipo = 'tarefa' and pai is null order by ordem", semana).map((t) => t.titulo);
  const carrosseis = rows<{ tema: string; pilar: string }>(brain.db, "select tema, pilar from ig_posts order by criado_em desc limit 40");
  return {
    semana,
    dias: Array.from({ length: 7 }, (_, i) => ({ dia: i, data: somaDias(semana, i) })),
    jaTemNaSemana: h.filter((r) => r.semana === semana).map((r) => ({ dia: r.dia, titulo: r.titulo })),
    quantidadeSugerida: ultimas.length ? Math.min(5, Math.max(3, Math.round(ultimas.reduce((a, b) => a + b, 0) / ultimas.length))) : 5,
    categorias: CATEGORIAS,
    categoriasNasUltimas4Semanas: Object.fromEntries(CATEGORIAS.map((c) => [c, recentes.filter((r) => r.categoria === c).length])),
    publicoNasUltimas4Semanas: { b2b: recentes.filter((r) => r.publico === "b2b").length, b2c: recentes.filter((r) => r.publico === "b2c").length },
    reelsJaFeitosOuPlanejados: h.filter((r) => r.semana !== semana).map((r) => ({ semana: r.semana, titulo: r.titulo, categoria: r.categoria || undefined, publico: r.publico })),
    temasDeCarrosselRecentes: carrosseis.map((c) => c.tema),
    tarefasDaSemana: tarefas,
  };
}

export interface ReelEntrada { dia?: number; titulo?: string; categoria?: string; roteiro?: string; responsavel?: string }

/** Grava os reels no Planejamento da semana. Barra título repetido (contra todo o histórico) e texto fora das regras. */
export function receberReels(brain: Brain, body: { semana?: string; reels?: ReelEntrada[] }) {
  const semana = body.semana ? segundaDe(String(body.semana)) : proximaSemana(brain);
  const lista = Array.isArray(body.reels) ? body.reels : [];
  if (lista.length < 1 || lista.length > 7) throw new BrainError("invalid", "Mande de 1 a 7 reels.");
  const h = historico(brain);
  const novos: ReelEntrada[] = [];
  const rejeitados: { titulo: string; motivo: string }[] = [];
  for (const r of lista) {
    const titulo = String(r.titulo ?? "").trim().slice(0, 300);
    const roteiro = String(r.roteiro ?? "").trim();
    const categoria = String(r.categoria ?? "").trim().toLowerCase();
    if (!titulo || !roteiro) { rejeitados.push({ titulo: titulo || "(sem título)", motivo: "Faltou título ou roteiro." }); continue; }
    if (!(CATEGORIAS as readonly string[]).includes(categoria)) { rejeitados.push({ titulo, motivo: `categoria deve ser ${CATEGORIAS.join(", ")}.` }); continue; }
    if (roteiro.length > MAX_ROTEIRO) { rejeitados.push({ titulo, motivo: `roteiro acima de ${MAX_ROTEIRO} caracteres.` }); continue; }
    const igual = [...h.map((x) => x.titulo), ...novos.map((x) => x.titulo ?? "")].find((t) => parecidos(t, titulo));
    if (igual) { rejeitados.push({ titulo, motivo: `parecido com um reel que já existe: "${igual}".` }); continue; }
    const motivo = revisarTexto(`${titulo}\n${roteiro}`);
    if (motivo) { rejeitados.push({ titulo, motivo: `conformidade: ${motivo}.` }); continue; }
    novos.push({ ...r, titulo, categoria, roteiro });
  }
  const agora = brain.clock();
  let ordem = row<{ m: number | null }>(brain.db, "select max(ordem) as m from plan_itens where semana = ?", semana)?.m ?? 0;
  for (const r of novos) {
    const dia = r.dia == null ? null : Math.min(6, Math.max(0, Number(r.dia) | 0));
    run(brain.db, "insert into plan_itens (id, semana, tipo, titulo, dia, formato, responsavel, status, pai, ordem, notas, criado_em) values (?, ?, 'post', ?, ?, 'reel', ?, 'pendente', null, ?, ?, ?)",
      crypto.randomUUID(), semana, r.titulo ?? "", dia, String(r.responsavel ?? "Felipe Dalpra").slice(0, 60), ++ordem, r.roteiro ?? "", agora);
  }
  if (novos.length) { brain.audit("sistema", "reels_semana", semana, { criados: novos.length, rejeitados: rejeitados.length }); brain.emit("change"); }
  return { semana, criados: novos.length, rejeitados };
}
