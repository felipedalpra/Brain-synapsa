#!/usr/bin/env node
// Plano visual do dia: que cena as fotos mostram, se a capa leva foto, qual layout e quais fotos nunca repetir.
// Lê o que o Brain já publicou (GET /api/instagram/contexto, campo "visuais") e não repete cena, tipo de capa, layout nem foto recentes.
// Sem BRAIN_URL e IG_TOKEN, ou se o Brain não responder, usa só a rotação pela data.
// Uso: node instagram/variedade.mjs [AAAA-MM-DD]   (imprime o plano em JSON)
// Também é importado por fotos.mjs e render.mjs.
import { fileURLToPath } from "node:url";

// Cada cena é um jeito de mostrar uma pessoa. "q" é a busca no Pexels (em inglês); "tags" casam com o catálogo instagram/fotos.json.
export const CENAS = [
  { nome: "consultorio-lado", q: "therapist and client talking in office side view", tags: ["sessao", "terapia", "consultorio", "atendimento"] },
  { nome: "mesa-notebook", q: "woman working on laptop at desk home office", tags: ["trabalho", "laptop", "organizacao", "gestao"] },
  { nome: "maos-objetos", q: "hands writing in notebook coffee cup desk close up", tags: ["anotacoes", "prontuario", "escrita", "agenda"] },
  { nome: "conversa-dupla", q: "two women colleagues talking over coffee", tags: ["conversa", "colegas", "comunidade", "equipe"] },
  { nome: "ao-ar-livre", q: "woman walking outdoors city morning light", tags: ["calma", "autocuidado", "carreira", "reflexao"] },
  { nome: "homem-profissional", q: "male professional working laptop office", tags: ["masculino", "psicologo", "trabalho"] },
  { nome: "estudo-leitura", q: "woman reading book studying library", tags: ["estudo", "biblioteca", "formacao", "graduacao"] },
  { nome: "grupo-reuniao", q: "small team meeting around table", tags: ["equipe", "reuniao", "comunidade", "colegas"] },
  { nome: "planejamento", q: "planning calendar notebook desk organized", tags: ["agenda", "organizacao", "planejamento", "rotina"] },
  { nome: "sala-vazia", q: "empty therapy room armchair plants natural light", tags: ["consultorio", "sala", "ambiente"] },
];
export const LAYOUTS = ["cheia", "metade", "moldura"];
const mod = (a, b) => ((a % b) + b) % b;
const dnum = (dia) => Math.floor(Date.parse(`${dia}T00:00:00Z`) / 86400000);
const hash = (n) => { let s = (n * 2654435761) >>> 0; s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0; s = Math.imul(s ^ (s >>> 13), 3266489909) >>> 0; return (s ^ (s >>> 16)) >>> 0; };

/** recentes = lista "visuais" do contexto, do mais novo para o mais antigo. Devolve o plano de hoje. */
export function planejar(dia, recentes = []) {
  const n = dnum(dia), h = hash(n);
  const cenasUsadas = recentes.slice(0, 5).map((v) => v.cena);
  const livres = CENAS.filter((c) => !cenasUsadas.includes(c.nome));
  const base = livres.length ? livres : CENAS;
  // sem histórico do Brain: rotação pela data, que não repete cena em 10 dias seguidos (7 e 10 são primos entre si)
  const cena = recentes.length ? base[h % base.length] : CENAS[mod(n * 7, CENAS.length)];
  // capa só tipográfica quando as duas últimas tiveram foto; com foto quando a última foi tipográfica; no resto, 1 em 3 pela data
  const capas = recentes.map((v) => v.capa).filter(Boolean);
  const capa = capas.length >= 2 && capas[0] === "foto" && capas[1] === "foto" ? "tipografica" : capas[0] === "tipografica" ? "foto" : mod(n, 3) === 2 ? "tipografica" : "foto";
  const layoutsUsados = recentes.filter((v) => v.capa === "foto").slice(0, 2).map((v) => v.layout);
  const lays = LAYOUTS.filter((l) => !layoutsUsados.includes(l));
  const layout = recentes.length ? (lays.length ? lays : LAYOUTS)[(h >>> 3) % (lays.length ? lays.length : LAYOUTS.length)] : LAYOUTS[mod(n, LAYOUTS.length)];
  const fundoTip = ["marca", "escuro", "suave"][(h >>> 5) % 3];
  const evitarFotos = [...new Set(recentes.slice(0, 30).flatMap((v) => v.fotos ?? []).map(String))];
  return { dia, cena: cena.nome, q: cena.q, tags: cena.tags, capa, layout, fundoTipografica: fundoTip, evitarFotos, cenasEvitadas: cenasUsadas };
}

/** Busca o histórico visual no Brain; qualquer falha devolve [] e o plano cai na rotação pela data. */
export async function historico() {
  const base = (process.env.BRAIN_URL ?? "").replace(/\/+$/, ""), token = process.env.IG_TOKEN ?? "";
  if (!base || !token) return [];
  try {
    const r = await fetch(`${base}/api/instagram/contexto`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j.visuais) ? j.visuais : [];
  } catch { return []; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dia = process.argv[2] ?? new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  console.log(JSON.stringify(planejar(dia, await historico()), null, 1));
}
