// Instagram: fila de posts prontos (carrossel ou imagem única) que chegam de fora já renderizados.
// Quem cria o conteúdo é uma sessão agendada do Claude (Fable), fora do Brain; ela entrega aqui por um token que só ENFILEIRA.
// Publicar continua sendo decisão sua: aprovação na Central ou, se você ligar, publicação automática no horário agendado.
import { BrainError, type Brain } from "./brain";
import { TEXT_RULES } from "./compliance";
import { row, rows, run } from "./sql";

type Env = Record<string, string | undefined>;
const MAX_SLIDES = 10; // limite do carrossel da API do Instagram
const MAX_B64 = 1_300_000; // ~950 KB por imagem; cada uma vira uma linha (limite de 2 MB por linha no SQLite do Durable Object)

export type IgStatus = "pendente" | "aprovado" | "rejeitado" | "publicado" | "falhou";
export interface IgPost {
  id: string; status: IgStatus; tema: string; pilar: string; maturidade: string; legenda: string; textos: string; creditos: string;
  agendadoPara: number; criadoEm: number; publicadoEm: number | null; permalink: string | null; erro: string | null; midias: string[];
  /** Reel (vídeo): `video` é o endereço do arquivo quando já foi enviado, `null` enquanto falta enviar. */
  reel: boolean; video: string | null; videoBytes: number;
}
type Linha = { id: string; status: IgStatus; tema: string; pilar: string; maturidade: string; legenda: string; textos: string; creditos: string; agendado_para: number; criado_em: number; publicado_em: number | null; permalink: string | null; erro: string | null };

const igual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
/** O token de entrega só enfileira e lê o histórico de temas. Não aprova nem publica. */
export function tokenValido(env: Env, req: Request): boolean {
  const t = env.IG_INGEST_TOKEN?.trim();
  const h = req.headers.get("authorization") ?? "";
  return !!t && t.length >= 24 && igual(h, `Bearer ${t}`);
}

/** As mesmas regras de texto das propostas (sem promessa de resultado, sem desconto, sem dado clínico, sem pressão). */
export function revisarTexto(texto: string): string | null {
  // Em post público, "prontuário" é nome de funcionalidade, não dado de paciente: aqui a regra clínica barra só o que identifica alguém.
  if (/\b(cpf|diagn[oó]stico d[eao] (meu|minha|um|uma) paciente|cid[- ]?\d|laudo d[eao])\b/i.test(texto)) return "cita dado clínico de paciente, que nunca entra no Brain";
  for (const r of TEXT_RULES) if (r.id !== "clinico" && r.test.test(texto)) return r.why;
  return null;
}

const MATURIDADES = new Set(["existe", "piloto", "plano", "educativo"]);

/** Horário padrão de publicação: 13h de Brasília (16h UTC; o Brasil não tem horário de verão). */
export const HORA_PADRAO_UTC = 16;
/** Próximo 13h de Brasília depois de `agora`: é o horário usado quando quem envia o post não manda `agendar_para`. */
export function proximoHorarioPadrao(agora: number): number {
  const d = new Date(agora);
  const hoje = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), HORA_PADRAO_UTC);
  return hoje > agora ? hoje : hoje + 86_400_000;
}

/** O que o post tem de visual (fotos usadas, tipo de capa, cena, layout e estilo), para o gerador não repetir. Tudo opcional e limitado. */
export type IgVisual = { fotos: string[]; capa: string; cena: string; layout: string; estilo: string };
export function lerVisual(v: unknown): IgVisual | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, t = (x: unknown, n: number) => String(x ?? "").trim().slice(0, n);
  const fotos = Array.isArray(o.fotos) ? o.fotos.map((f) => t(f, 20)).filter(Boolean).slice(0, 12) : [];
  const r = { fotos, capa: t(o.capa, 20), cena: t(o.cena, 40), layout: t(o.layout, 20), estilo: t(o.estilo, 20) };
  return r.fotos.length || r.capa || r.cena ? r : null;
}

export function receberPost(brain: Brain, body: Record<string, unknown>, origem: string): { id: string; status: IgStatus; agendadoPara: number } {
  const s = (k: string, max: number) => String(body[k] ?? "").trim().slice(0, max);
  const legenda = s("legenda", 2200), tema = s("tema", 160), pilar = s("pilar", 100), textos = s("textos", 6000), creditos = s("creditos", 600), chave = s("chave", 120);
  const maturidade = s("maturidade", 20) || "educativo";
  const slides = Array.isArray(body.slides) ? (body.slides as unknown[]).map(String) : [];
  if (!legenda || !tema) throw new BrainError("invalid", "Faltou tema ou legenda.");
  if (!MATURIDADES.has(maturidade)) throw new BrainError("invalid", "maturidade deve ser existe, piloto, plano ou educativo.");
  if (slides.length < 1 || slides.length > MAX_SLIDES) throw new BrainError("invalid", `Mande de 1 a ${MAX_SLIDES} imagens.`);
  for (const b of slides) {
    if (b.length > MAX_B64) throw new BrainError("invalid", "Imagem grande demais: exporte em JPEG com até ~900 KB.");
    if (!b.startsWith("/9j/")) throw new BrainError("invalid", "As imagens devem ser JPEG em base64 (o Instagram só aceita JPEG).");
  }
  const motivo = revisarTexto(`${legenda}\n${textos}`);
  if (motivo) throw new BrainError("invalid", `A conformidade barrou esse post: ${motivo}. Reescreva e mande de novo.`);
  if (chave) {
    const ja = row<{ id: string; status: IgStatus; agendado_para: number }>(brain.db, "select id, status, agendado_para from ig_posts where chave = ?", chave);
    if (ja) return { id: ja.id, status: ja.status, agendadoPara: ja.agendado_para };
  }
  const agora = brain.clock();
  const ag = Date.parse(String(body.agendar_para ?? ""));
  const agendado = Number.isFinite(ag) && ag > agora ? ag : proximoHorarioPadrao(agora);
  const id = crypto.randomUUID();
  brain.db.transaction(() => {
    run(brain.db, "insert into ig_posts (id, chave, status, tema, pilar, maturidade, legenda, textos, creditos, agendado_para, criado_em) values (?, ?, 'pendente', ?, ?, ?, ?, ?, ?, ?, ?)", id, chave || null, tema, pilar, maturidade, legenda, textos, creditos, agendado, agora);
    slides.forEach((b, i) => run(brain.db, "insert into ig_midia (id, post_id, ordem, b64) values (?, ?, ?, ?)", crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8), id, i, b));
    const vis = lerVisual(body.visual);
    if (vis) run(brain.db, "insert into ig_visual (post_id, fotos, capa, cena, layout, estilo) values (?, ?, ?, ?, ?, ?)", id, JSON.stringify(vis.fotos), vis.capa, vis.cena, vis.layout, vis.estilo);
  });
  brain.setPolicy("ig_origem", origem);
  brain.audit("sistema", "ig_recebeu", tema, { slides: slides.length, maturidade });
  brain.emit("change");
  return { id, status: "pendente", agendadoPara: agendado };
}

export const VIDEO_MAX = 100 * 1024 * 1024; // limite do corpo de uma requisição no Cloudflare; o Instagram aceita até 300 MB
const PARTE = 786_432; // 768 KB por linha (multiplo de 3: o base64 de cada parte fecha sozinho; ~1 MB de texto, abaixo do limite de 2 MB por linha)

const paraB64 = (u: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const deB64 = (b: string): Uint8Array => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

/** Reel entra na fila sem o vídeo; o arquivo vem na sequência (gravarVideo). Mesmas regras de texto dos outros posts. */
export function receberReel(brain: Brain, body: Record<string, unknown>, origem?: string): { id: string } {
  const s = (k: string, max: number) => String(body[k] ?? "").trim().slice(0, max);
  const legenda = s("legenda", 2200), tema = s("tema", 160), pilar = s("pilar", 100) || "Reel";
  const maturidade = s("maturidade", 20) || "educativo";
  if (!legenda || !tema) throw new BrainError("invalid", "Faltou título ou legenda.");
  if (!MATURIDADES.has(maturidade)) throw new BrainError("invalid", "maturidade deve ser existe, piloto, plano ou educativo.");
  const motivo = revisarTexto(`${legenda}\n${tema}`);
  if (motivo) throw new BrainError("invalid", `A conformidade barrou esse reel: ${motivo}. Reescreva e mande de novo.`);
  const agora = brain.clock();
  const ag = Date.parse(String(body.agendar_para ?? ""));
  const agendado = Number.isFinite(ag) && ag > agora ? ag : proximoHorarioPadrao(agora);
  const id = crypto.randomUUID();
  if (origem?.startsWith("https://")) brain.setPolicy("ig_origem", origem);
  brain.db.transaction(() => {
    run(brain.db, "insert into ig_posts (id, chave, status, tema, pilar, maturidade, legenda, textos, creditos, agendado_para, criado_em) values (?, null, 'pendente', ?, ?, ?, ?, '', '', ?, ?)", id, tema, pilar, maturidade, legenda, agendado, agora);
    run(brain.db, "insert into ig_video (post_id, chave, tamanho, removido, criado_em) values (?, null, 0, 0, ?)", id, agora);
  });
  brain.audit("voce", "ig_reel_criado", tema);
  brain.emit("change");
  return { id };
}

/** Estado do vídeo de um post: `reel` é verdadeiro se o post foi criado como reel; `video` só aparece quando o arquivo já está guardado. */
export function videoDe(brain: Brain, id: string): { reel: boolean; video: string | null; videoBytes: number } {
  const v = row<{ chave: string | null; tamanho: number; removido: number }>(brain.db, "select chave, tamanho, removido from ig_video where post_id = ?", id);
  if (!v) return { reel: false, video: null, videoBytes: 0 };
  return { reel: true, video: v.chave && !v.removido ? `/api/video/${v.chave}.mp4` : null, videoBytes: v.chave && !v.removido ? v.tamanho : 0 };
}

/** Guarda o arquivo do reel em partes (o Durable Object não tem pasta de arquivos). Confere tamanho, formato MP4 e só então publica o endereço. */
export async function gravarVideo(brain: Brain, id: string, corpo: ReadableStream<Uint8Array> | null, tamanho: number): Promise<{ bytes: number }> {
  const p = row<Linha>(brain.db, "select * from ig_posts where id = ?", id);
  const v = row<{ chave: string | null }>(brain.db, "select chave from ig_video where post_id = ?", id);
  if (!p || !v) throw new BrainError("not_found", "Reel não encontrado.");
  if (p.status === "publicado" || p.status === "rejeitado") throw new BrainError("invalid", "Esse reel já foi encerrado.");
  if (!corpo || !Number.isFinite(tamanho) || tamanho <= 0) throw new BrainError("invalid", "Mande o arquivo de vídeo no corpo da requisição.");
  if (tamanho > VIDEO_MAX) throw new BrainError("invalid", `Vídeo grande demais: o limite aqui é ${VIDEO_MAX / 1024 / 1024} MB. Exporte com bitrate menor.`);
  const chave = (crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "")).slice(0, 40);
  const leitor = corpo.getReader();
  let buf = new Uint8Array(0), ordem = 0, total = 0, conferido = false;
  const gravar = (u: Uint8Array) => { run(brain.db, "insert into ig_video_parte (chave, ordem, b64) values (?, ?, ?)", chave, ordem++, paraB64(u)); };
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.length;
      if (total > tamanho || total > VIDEO_MAX) throw new BrainError("invalid", "O arquivo é maior do que o informado.");
      const junto = new Uint8Array(buf.length + value.length);
      junto.set(buf); junto.set(value, buf.length);
      if (!conferido && junto.length >= 8) {
        if (String.fromCharCode(...junto.subarray(4, 8)) !== "ftyp") throw new BrainError("invalid", "O arquivo precisa ser um vídeo MP4 (H.264 + AAC).");
        conferido = true;
      }
      let ini = 0;
      while (junto.length - ini >= PARTE) { gravar(junto.subarray(ini, ini + PARTE)); ini += PARTE; }
      buf = junto.slice(ini);
    }
    if (buf.length) gravar(buf);
    if (total !== tamanho) throw new BrainError("invalid", "O envio foi interrompido: o arquivo chegou incompleto.");
    if (ordem === 0) throw new BrainError("invalid", "Arquivo vazio.");
  } catch (e) {
    run(brain.db, "delete from ig_video_parte where chave = ?", chave);
    throw e;
  }
  run(brain.db, "update ig_video set chave = ?, tamanho = ?, removido = 0 where post_id = ?", chave, total, id);
  if (v.chave) run(brain.db, "delete from ig_video_parte where chave = ?", v.chave);
  brain.audit("voce", "ig_reel_video", p.tema, { mb: Math.round(total / 1048576) });
  brain.emit("change");
  return { bytes: total };
}

/** O vídeo público que o Instagram (e o player da Central) busca. Aceita Range, que o Instagram usa para baixar. */
export function servirVideo(brain: Brain, nome: string, req: Request): Response {
  const m = nome.match(/^([a-f0-9]{40})\.mp4$/);
  const v = m ? row<{ tamanho: number }>(brain.db, "select tamanho from ig_video where chave = ? and removido = 0", m[1]!) : undefined;
  if (!m || !v) return new Response("não encontrado", { status: 404 });
  const chave = m[1]!, tam = v.tamanho;
  let ini = 0, fim = tam - 1, status = 200;
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (r && (r[1] || r[2])) {
    if (r[1]) { ini = Number(r[1]); fim = r[2] ? Math.min(Number(r[2]), tam - 1) : tam - 1; } else { ini = Math.max(0, tam - Number(r[2])); }
    if (ini > fim || ini >= tam) return new Response("faixa inválida", { status: 416, headers: { "content-range": `bytes */${tam}` } });
    status = 206;
  }
  const h: Record<string, string> = { "content-type": "video/mp4", "accept-ranges": "bytes", "content-length": String(fim - ini + 1), "cache-control": "public, max-age=3600", ...(status === 206 ? { "content-range": `bytes ${ini}-${fim}/${tam}` } : {}) };
  if (req.method === "HEAD") return new Response(null, { status, headers: h });
  let atual = Math.floor(ini / PARTE);
  const ultima = Math.floor(fim / PARTE);
  const corpo = new ReadableStream<Uint8Array>({
    pull(c) {
      if (atual > ultima) { c.close(); return; }
      const b = row<{ b64: string }>(brain.db, "select b64 from ig_video_parte where chave = ? and ordem = ?", chave, atual);
      if (!b) { c.error(new Error("vídeo incompleto")); return; }
      const u = deB64(b.b64), base = atual * PARTE;
      c.enqueue(u.subarray(Math.max(0, ini - base), Math.min(u.length, fim - base + 1)));
      atual++;
    },
  });
  return new Response(corpo, { status, headers: h });
}

/** Apaga os arquivos de reels rejeitados, trocados ou já publicados (depois de algumas horas, para o Instagram terminar de buscar). */
export function limparVideos(brain: Brain): number {
  const lim = brain.clock() - 6 * 3_600_000;
  const velhos = rows<{ post_id: string; chave: string }>(brain.db,
    "select v.post_id, v.chave from ig_video v join ig_posts p on p.id = v.post_id where v.chave is not null and (v.removido = 1 or p.status = 'rejeitado' or (p.status = 'publicado' and p.publicado_em < ?))", lim);
  for (const v of velhos) {
    run(brain.db, "delete from ig_video_parte where chave = ?", v.chave);
    run(brain.db, "update ig_video set chave = null, removido = 1 where post_id = ?", v.post_id);
  }
  run(brain.db, "delete from ig_video_parte where chave not in (select chave from ig_video where chave is not null)");
  return velhos.length;
}

/** Reels em processamento no Instagram: o alarme chama isto para terminar sem esperar a rotina seguinte. */
export async function retomarReels(brain: Brain, env: Env, f: typeof fetch = fetch): Promise<boolean> {
  const p = row<{ id: string }>(brain.db, "select p.id from ig_posts p join ig_progresso g on g.post_id = p.id join ig_video v on v.post_id = p.id where p.status = 'aprovado' and v.chave is not null limit 1");
  if (!p) return false;
  try { await publicarPost(brain, env, p.id, f); } catch { /* o erro fica registrado no próprio post */ }
  return !!row(brain.db, "select 1 as x from ig_progresso g join ig_posts p on p.id = g.post_id where p.id = ? and p.status = 'aprovado'", p.id);
}

/** A imagem pública que o Instagram vai buscar. O id é aleatório (160 bits) e só existe para posts da fila. */
export function servirMidia(brain: Brain, nome: string): Response {
  const m = nome.match(/^([a-f0-9]{40})\.jpg$/);
  const r = m ? row<{ b64: string }>(brain.db, "select b64 from ig_midia where id = ?", m[1]!) : undefined;
  if (!r) return new Response("não encontrado", { status: 404 });
  const bin = Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0));
  return new Response(bin, { status: 200, headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
}

const ver = (brain: Brain, l: Linha): IgPost => ({
  id: l.id, status: l.status, tema: l.tema, pilar: l.pilar, maturidade: l.maturidade, legenda: l.legenda, textos: l.textos, creditos: l.creditos,
  agendadoPara: l.agendado_para, criadoEm: l.criado_em, publicadoEm: l.publicado_em, permalink: l.permalink, erro: l.erro,
  midias: rows<{ id: string }>(brain.db, "select id from ig_midia where post_id = ? order by ordem", l.id).map((m) => `/api/midia/${m.id}.jpg`),
  ...videoDe(brain, l.id),
});

export interface IgPainel { configurado: boolean; tokenEntrega: boolean; auto: boolean; posts: IgPost[] }
export function igPainel(brain: Brain, env: Env): IgPainel {
  const ls = rows<Linha>(brain.db, "select * from ig_posts order by case status when 'pendente' then 0 when 'falhou' then 1 when 'aprovado' then 2 else 3 end, agendado_para desc limit 60");
  return { configurado: !!(env.META_SYSTEM_USER_TOKEN && env.META_IG_ID), tokenEntrega: !!env.IG_INGEST_TOKEN, auto: brain.policy<boolean>("ig_auto_publicar", false) === true, posts: ls.map((l) => ver(brain, l)) };
}

/** Para a sessão que cria o conteúdo não repetir tema: o que já foi feito e o que está na fila. Sem imagens. */
export interface IgDesempenhoItem { n: number; alcanceMedio: number; taxaAcao: number }
export interface IgDesempenho { formatos: { carrossel: IgDesempenhoItem; estatico: IgDesempenhoItem }; tipos: (IgDesempenhoItem & { tipo: string })[] }

const TIPO_NO_PILAR = /est[aá]tico\s*[·:]\s*([^|]+)$/i;
function resumir(l: { alcance: number; acao: number }[]): IgDesempenhoItem {
  if (!l.length) return { n: 0, alcanceMedio: 0, taxaAcao: 0 };
  return { n: l.length, alcanceMedio: Math.round(l.reduce((t, x) => t + x.alcance, 0) / l.length), taxaAcao: Math.round((l.reduce((t, x) => t + x.acao / x.alcance, 0) / l.length) * 10_000) / 10_000 };
}

/** Como cada formato e cada tipo de estático performou. Taxa de ação = (salvos + compartilhamentos + comentários) / alcance.
 *  O tipo do estático vem do fim do campo `pilar`, escrito como "<pilar de conteúdo> | estático · <nome do tipo>". */
export function igDesempenho(brain: Brain): IgDesempenho {
  const ls = rows<{ pilar: string; tipo: string | null; alcance: number | null; salvos: number | null; compartilhados: number | null; comentarios: number | null }>(brain.db,
    "select p.pilar, m.tipo, m.alcance, m.salvos, m.compartilhados, m.comentarios from ig_posts p join ig_post_metricas m on m.media_id = p.media_id where p.status = 'publicado' and m.alcance > 0");
  const ponto = (l: (typeof ls)[number]) => ({ alcance: l.alcance ?? 0, acao: (l.salvos ?? 0) + (l.compartilhados ?? 0) + (l.comentarios ?? 0) });
  const car = ls.filter((l) => /carousel|album/i.test(l.tipo ?? ""));
  const est = ls.filter((l) => !/carousel|album/i.test(l.tipo ?? ""));
  const por = new Map<string, ReturnType<typeof ponto>[]>();
  for (const l of est) { const m = TIPO_NO_PILAR.exec(l.pilar); if (!m) continue; const k = m[1]!.trim().toLowerCase(); por.set(k, [...(por.get(k) ?? []), ponto(l)]); }
  return { formatos: { carrossel: resumir(car.map(ponto)), estatico: resumir(est.map(ponto)) }, tipos: [...por].map(([tipo, v]) => ({ tipo, ...resumir(v) })).sort((a, b) => b.taxaAcao - a.taxaAcao) };
}

export function igContexto(brain: Brain): { recentes: { tema: string; pilar: string; maturidade: string; status: IgStatus; dia: string; motivoRejeicao?: string }[]; visuais: (IgVisual & { dia: string })[]; pendentes: number; proximoLivre: number; desempenho: IgDesempenho } {
  const ls = rows<Linha>(brain.db, "select * from ig_posts order by criado_em desc limit 60");
  const fila = ls.filter((l) => l.status === "pendente" || l.status === "aprovado");
  const vis = rows<{ post_id: string; fotos: string; capa: string; cena: string; layout: string; estilo: string }>(brain.db, "select * from ig_visual");
  const porPost = new Map(vis.map((v) => [v.post_id, v]));
  const visuais = ls.filter((l) => l.status !== "rejeitado" && porPost.has(l.id)).slice(0, 40).map((l) => { const v = porPost.get(l.id)!; let fotos: string[] = []; try { fotos = JSON.parse(v.fotos) as string[]; } catch { /* linha antiga */ } return { dia: new Date(l.agendado_para).toISOString().slice(0, 10), fotos, capa: v.capa, cena: v.cena, layout: v.layout, estilo: v.estilo }; });
  return {
    visuais,
    recentes: ls.map((l) => ({ tema: l.tema, pilar: l.pilar, maturidade: l.maturidade, status: l.status, dia: new Date(l.agendado_para).toISOString().slice(0, 10), ...(l.status === "rejeitado" && l.erro ? { motivoRejeicao: l.erro } : {}) })),
    pendentes: fila.length, proximoLivre: Math.max(brain.clock(), ...fila.map((l) => l.agendado_para)),
    desempenho: igDesempenho(brain),
  };
}

export function decidirPost(brain: Brain, id: string, acao: "aprovar" | "rejeitar", motivo = ""): void {
  const p = row<Linha>(brain.db, "select * from ig_posts where id = ?", id);
  if (!p) throw new BrainError("not_found", "Post não encontrado.");
  if (p.status === "publicado") throw new BrainError("already_decided", "Esse post já foi publicado.");
  if (acao === "aprovar" && brain.killed()) throw new BrainError("kill_switch", "Botão de emergência ligado: aprovações bloqueadas.");
  if (acao === "aprovar" && videoDe(brain, id).reel && !videoDe(brain, id).video) throw new BrainError("invalid", "Envie o vídeo antes de aprovar o reel.");
  run(brain.db, "update ig_posts set status = ?, erro = ?, decidido_em = ? where id = ?", acao === "aprovar" ? "aprovado" : "rejeitado", acao === "rejeitar" ? motivo.slice(0, 300) || null : null, brain.clock(), id);
  if (acao === "rejeitar") run(brain.db, "delete from ig_midia where post_id = ?", id); // imagem rejeitada sai do ar na hora
  if (acao === "rejeitar") run(brain.db, "update ig_video set removido = 1 where post_id = ?", id); // o vídeo sai do ar na hora; o arquivo é apagado na limpeza
  brain.audit("voce", acao === "aprovar" ? "ig_aprovou" : "ig_rejeitou", p.tema);
  brain.emit("change");
}

export function editarLegenda(brain: Brain, id: string, legenda: string): void {
  const p = row<Linha>(brain.db, "select * from ig_posts where id = ?", id);
  if (!p) throw new BrainError("not_found", "Post não encontrado.");
  if (p.status === "publicado") throw new BrainError("already_decided", "Esse post já foi publicado.");
  const t = legenda.trim().slice(0, 2200);
  if (!t) throw new BrainError("invalid", "A legenda não pode ficar vazia.");
  const motivo = revisarTexto(t);
  if (motivo) throw new BrainError("invalid", `A conformidade barrou essa legenda: ${motivo}.`);
  run(brain.db, "update ig_posts set legenda = ? where id = ?", t, id);
  brain.emit("change");
}

async function graph(env: Env, f: typeof fetch, metodo: "GET" | "POST", caminho: string, params: Record<string, string>): Promise<Record<string, any>> {
  const v = env.META_GRAPH_VERSION ?? "v23.0";
  const qs = new URLSearchParams(params);
  const res = await f(`https://graph.facebook.com/${v}/${caminho}${metodo === "GET" ? `?${qs}` : ""}`, { method: metodo, headers: { authorization: `Bearer ${env.META_SYSTEM_USER_TOKEN}`, ...(metodo === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}) }, ...(metodo === "POST" ? { body: qs } : {}) });
  const body = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) throw new BrainError("invalid", `Instagram recusou (${res.status}): ${body.error?.message ?? "erro"}`);
  return body;
}

/** Publica um post aprovado: 1 imagem vira post simples; 2 a 10 viram carrossel. */
class Pausa extends Error { constructor() { super("pausa"); } }

export async function publicarPost(brain: Brain, env: Env, id: string, f: typeof fetch = fetch, espera: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<string> {
  if (brain.killed()) throw new BrainError("kill_switch", "Botão de emergência ligado.");
  const p = row<Linha>(brain.db, "select * from ig_posts where id = ?", id);
  if (!p) throw new BrainError("not_found", "Post não encontrado.");
  if (p.status === "publicado") throw new BrainError("already_decided", "Já foi publicado.");
  if (p.status !== "aprovado" && p.status !== "falhou") throw new BrainError("invalid", "Só publico o que foi aprovado.");
  const ig = env.META_IG_ID;
  if (!env.META_SYSTEM_USER_TOKEN || !ig) throw new BrainError("invalid", "Falta META_SYSTEM_USER_TOKEN ou META_IG_ID nos secrets do Brain.");
  const origem = env.BRAIN_PUBLIC_URL ?? brain.policy<string>("ig_origem", "");
  if (!/^https:\/\//.test(origem)) throw new BrainError("invalid", "Não sei o endereço público do Brain para o Instagram buscar as imagens.");
  const vid = row<{ chave: string | null; removido: number }>(brain.db, "select chave, removido from ig_video where post_id = ?", id);
  if (vid && (!vid.chave || vid.removido)) throw new BrainError("invalid", "O vídeo desse reel ainda não foi enviado.");
  const midias = vid ? [] : rows<{ id: string }>(brain.db, "select id from ig_midia where post_id = ? order by ordem", id).map((m) => `${origem}/api/midia/${m.id}.jpg`);
  if (!vid && !midias.length) throw new BrainError("invalid", "Esse post não tem imagem.");
  // marca antes de chamar: se a resposta se perder, não publica duas vezes
  run(brain.db, "update ig_posts set status = 'falhou', erro = 'publicação interrompida: confira o perfil antes de tentar de novo' where id = ?", id);
  // O Workers limita as chamadas por execução. Conto as minhas e, se faltar fôlego, guardo o progresso e continuo na próxima rodada.
  const LIMITE = 30;
  let usadas = 0;
  const fc = (async (...a: Parameters<typeof fetch>) => {
    if (++usadas > LIMITE) throw new Pausa();
    return f(...a);
  }) as typeof fetch;
  const prog = row<{ filhos: string; container: string | null }>(brain.db, "select filhos, container from ig_progresso where post_id = ?", id);
  const filhos: string[] = prog ? (JSON.parse(prog.filhos) as string[]) : [];
  try {
    const pronto = async (container: string, tentativas = 10, intervalo = 3000, o = "a imagem") => {
      for (let i = 0; i < tentativas; i++) {
        const st = await graph(env, fc, "GET", container, { fields: "status_code,status" });
        if (st.status_code === "FINISHED" || st.status_code === undefined) return;
        if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new BrainError("invalid", `O Instagram não processou ${o} (${st.status_code}${st.status ? `: ${String(st.status).slice(0, 160)}` : ""}).`);
        await espera(intervalo);
      }
      throw new Pausa();
    };
    let criacao: string;
    if (vid) {
      // Reel: o Instagram busca o vídeo pelo endereço público e processa por conta própria (leva de segundos a alguns minutos).
      criacao = prog?.container ?? (await graph(env, fc, "POST", `${ig}/media`, { media_type: "REELS", video_url: `${origem}/api/video/${vid.chave}.mp4`, caption: p.legenda, share_to_feed: "true" })).id;
      run(brain.db, "insert or replace into ig_progresso (post_id, filhos, container) values (?, '[]', ?)", id, criacao);
      await pronto(criacao, 20, 5000, "o vídeo");
    } else if (midias.length === 1) {
      criacao = prog?.container ?? (await graph(env, fc, "POST", `${ig}/media`, { image_url: midias[0]!, caption: p.legenda })).id;
      run(brain.db, "insert or replace into ig_progresso (post_id, filhos, container) values (?, '[]', ?)", id, criacao);
    } else if (prog?.container) {
      criacao = prog.container;
    } else {
      for (let i = filhos.length; i < midias.length; i++) {
        const c = (await graph(env, fc, "POST", `${ig}/media`, { image_url: midias[i]!, is_carousel_item: "true" })).id as string;
        filhos.push(c);
        run(brain.db, "insert or replace into ig_progresso (post_id, filhos, container) values (?, ?, null)", id, JSON.stringify(filhos));
      }
      for (const c of filhos) await pronto(c);
      criacao = (await graph(env, fc, "POST", `${ig}/media`, { media_type: "CAROUSEL", children: filhos.join(","), caption: p.legenda })).id;
      run(brain.db, "insert or replace into ig_progresso (post_id, filhos, container) values (?, ?, ?)", id, JSON.stringify(filhos), criacao);
    }
    if (!vid) await pronto(criacao);
    usadas = Math.min(usadas, LIMITE - 4);
    const mediaId = (await graph(env, fc, "POST", `${ig}/media_publish`, { creation_id: criacao })).id as string;
    const link = await graph(env, fc, "GET", mediaId, { fields: "permalink" }).then((r) => (r.permalink as string) ?? null).catch(() => null);
    run(brain.db, "update ig_posts set status = 'publicado', publicado_em = ?, media_id = ?, permalink = ?, erro = null where id = ?", brain.clock(), mediaId, link, id);
    run(brain.db, "delete from ig_progresso where post_id = ?", id);
    brain.audit("sistema", "ig_publicou", p.tema, { mediaId });
    brain.emit("change");
    return "Publicado no Instagram.";
  } catch (e) {
    if (e instanceof Pausa) {
      // nada foi publicado ainda: devolve para a fila e a próxima rodada continua de onde parou
      run(brain.db, "update ig_posts set status = 'aprovado', erro = 'em andamento: continuo na próxima rodada' where id = ?", id);
      brain.emit("change");
      return "Publicação em andamento: continua na próxima rodada.";
    }
    const msg = e instanceof Error ? e.message : String(e);
    run(brain.db, "update ig_posts set status = 'falhou', erro = ? where id = ?", msg.slice(0, 300), id);
    brain.emit("change");
    throw e;
  }
}

/** Roda no cron: publica o que está aprovado e com horário vencido (no máximo 1 por rodada). Com o automático ligado, aprova sozinho o que chegou há mais de `ig_auto_espera_h` horas. */
export async function publicarDevidos(brain: Brain, env: Env, f: typeof fetch = fetch): Promise<string | null> {
  if (brain.killed()) return null;
  const agora = brain.clock();
  if (brain.policy<boolean>("ig_auto_publicar", false) === true) {
    const esperaMs = Number(brain.policy("ig_auto_espera_h", 12)) * 3_600_000;
    for (const p of rows<{ id: string; tema: string }>(brain.db, "select id, tema from ig_posts where status = 'pendente' and agendado_para <= ? and criado_em <= ?", agora, agora - esperaMs)) {
      run(brain.db, "update ig_posts set status = 'aprovado', decidido_em = ? where id = ?", agora, p.id);
      brain.audit("sistema", "ig_aprovou_automatico", p.tema);
    }
  }
  const hoje = row<{ n: number }>(brain.db, "select count(*) as n from ig_posts where status = 'publicado' and publicado_em > ?", agora - 20 * 3_600_000)?.n ?? 0;
  if (hoje >= Number(brain.policy("ig_max_por_dia", 1))) return null;
  const prox = row<{ id: string }>(brain.db, "select id from ig_posts where status = 'aprovado' and agendado_para <= ? order by agendado_para asc limit 1", agora);
  if (!prox) return null;
  try { return await publicarPost(brain, env, prox.id, f); } catch (e) { return e instanceof Error ? e.message : String(e); }
}
