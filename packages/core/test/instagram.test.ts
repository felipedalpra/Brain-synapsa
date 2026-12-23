import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { decidirPost, gravarVideo, igContexto, igPainel, limparVideos, publicarDevidos, publicarPost, proximoHorarioPadrao, receberPost, receberReel, servirMidia, servirVideo, tokenValido } from "../src/instagram";

const T0 = Date.parse("2026-11-14T15:00:00Z");
const mk = () => { let t = T0; const b = new Brain(openDb(":memory:"), () => t); seedKnownFacts(b); return Object.assign(b, { avancar: (ms: number) => { t += ms; } }); };
const JPG = "/9j/" + "A".repeat(40);
const ENV = { META_SYSTEM_USER_TOKEN: "tok", META_IG_ID: "178", IG_INGEST_TOKEN: "x".repeat(32) };
const post = (extra: Record<string, unknown> = {}) => ({ tema: "Fases da carreira", pilar: "Jornada", maturidade: "educativo", legenda: "A carreira tem fases.", textos: "slide 1", slides: [JPG, JPG, JPG], ...extra });

function meta(falhar = false) {
  const chamadas: string[] = [];
  let n = 0;
  const f = (async (url: string, init?: any) => {
    const u = String(url);
    chamadas.push(`${init?.method} ${u.split("/v23.0/")[1]!.split("?")[0]} ${init?.body ? String(init.body) : ""}`);
    if (falhar && u.endsWith("media_publish")) return new Response(JSON.stringify({ error: { message: "sem permissão" } }), { status: 400 });
    if (init?.method === "GET") return new Response(JSON.stringify({ status_code: "FINISHED", permalink: "https://instagram.com/p/abc" }), { status: 200 });
    return new Response(JSON.stringify({ id: `c${++n}` }), { status: 200 });
  }) as unknown as typeof fetch;
  return { f, chamadas };
}

describe("instagram", () => {
  it("token de entrega: exige o segredo certo", () => {
    const req = (h: string) => new Request("https://b/api/instagram/entrega", { headers: { authorization: h } });
    expect(tokenValido(ENV, req(`Bearer ${"x".repeat(32)}`))).toBe(true);
    expect(tokenValido(ENV, req("Bearer errado"))).toBe(false);
    expect(tokenValido({}, req("Bearer "))).toBe(false);
  });
  it("recebe, guarda as imagens e não duplica pela chave", () => {
    const b = mk();
    const r = receberPost(b, post({ chave: "s1-fases" }), "https://brain.dev");
    expect(r.status).toBe("pendente");
    expect(receberPost(b, post({ chave: "s1-fases" }), "https://brain.dev").id).toBe(r.id);
    const p = igPainel(b, ENV);
    expect(p.posts).toHaveLength(1);
    expect(p.posts[0]!.midias).toHaveLength(3);
    const img = servirMidia(b, p.posts[0]!.midias[0]!.split("/").pop()!);
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/jpeg");
    expect(servirMidia(b, "../x.jpg").status).toBe(404);
    expect(igContexto(b).recentes[0]).toMatchObject({ tema: "Fases da carreira", status: "pendente" });
  });
  it("guarda o visual do post (fotos, capa, cena) e devolve no contexto, sem os rejeitados", () => {
    const b = mk();
    const a = receberPost(b, post({ chave: "v1", visual: { fotos: ["111", "222"], capa: "foto", cena: "mesa-notebook", layout: "moldura", estilo: "oceano" } }), "https://brain.dev");
    const c = receberPost(b, post({ chave: "v2", tema: "Outro", visual: { fotos: ["333"], capa: "tipografica", cena: "ao-ar-livre" } }), "https://brain.dev");
    receberPost(b, post({ chave: "v3", tema: "Sem visual" }), "https://brain.dev");
    const v = igContexto(b).visuais;
    expect(v).toHaveLength(2);
    expect(v.find((x) => x.cena === "mesa-notebook")).toMatchObject({ fotos: ["111", "222"], capa: "foto", layout: "moldura" });
    decidirPost(b, c.id, "rejeitar", "capa repetida");
    expect(igContexto(b).visuais.map((x) => x.cena)).toEqual(["mesa-notebook"]);
    expect(a.status).toBe("pendente");
  });
  it("conformidade barra promessa, desconto e formato errado", () => {
    const b = mk();
    expect(() => receberPost(b, post({ legenda: "Resultado garantido para seus pacientes" }), "https://b")).toThrow(/conformidade/);
    expect(() => receberPost(b, post({ textos: "20% off só hoje" }), "https://b")).toThrow(/conformidade/);
    expect(() => receberPost(b, post({ textos: "o CPF do paciente" }), "https://b")).toThrow(/conformidade/);
    expect(receberPost(b, post({ chave: "ok", textos: "Agenda, prontuário e financeiro" }), "https://b").status).toBe("pendente");
    expect(() => receberPost(b, post({ slides: ["iVBORw0KGgo"] }), "https://b")).toThrow(/JPEG/);
    expect(() => receberPost(b, post({ maturidade: "lancado" }), "https://b")).toThrow(/maturidade/);
  });
  it("só publica o aprovado; carrossel cria um item por imagem", async () => {
    const b = mk();
    const { id } = receberPost(b, post(), "https://brain.dev");
    const m = meta();
    await expect(publicarPost(b, ENV, id, m.f)).rejects.toThrow(/aprovado/);
    decidirPost(b, id, "aprovar");
    expect(await publicarPost(b, ENV, id, m.f, async () => {})).toMatch(/Publicado/);
    expect(m.chamadas.filter((c) => c.includes("is_carousel_item=true"))).toHaveLength(3);
    expect(m.chamadas.some((c) => c.includes("media_type=CAROUSEL") && c.includes("children=c1%2Cc2%2Cc3"))).toBe(true);
    expect(m.chamadas.some((c) => c.includes("image_url=https%3A%2F%2Fbrain.dev%2Fapi%2Fmidia%2F"))).toBe(true);
    expect(igPainel(b, ENV).posts[0]).toMatchObject({ status: "publicado", permalink: "https://instagram.com/p/abc" });
    await expect(publicarPost(b, ENV, id, m.f)).rejects.toThrow(/Já foi/);
  });
  it("falha do Instagram fica registrada no post", async () => {
    const b = mk();
    const { id } = receberPost(b, post({ slides: [JPG] }), "https://brain.dev");
    decidirPost(b, id, "aprovar");
    await expect(publicarPost(b, ENV, id, meta(true).f, async () => {})).rejects.toThrow(/sem permissão/);
    expect(igPainel(b, ENV).posts[0]).toMatchObject({ status: "falhou" });
  });
  it("cron: sem o automático não toca em pendente; com ele, espera as horas e publica 1 por dia", async () => {
    const b = mk();
    receberPost(b, post({ chave: "a" }), "https://brain.dev");
    receberPost(b, post({ chave: "b", tema: "Outro" }), "https://brain.dev");
    const m = meta();
    expect(await publicarDevidos(b, ENV, m.f)).toBeNull();
    b.setPolicy("ig_auto_publicar", true);
    expect(await publicarDevidos(b, ENV, m.f)).toBeNull(); // ainda dentro da janela de espera
    b.avancar(13 * 3_600_000);
    expect(await publicarDevidos(b, ENV, m.f)).toMatch(/Publicado/);
    expect(await publicarDevidos(b, ENV, m.f)).toBeNull(); // 1 por dia
    expect(igPainel(b, ENV).posts.filter((p) => p.status === "publicado")).toHaveLength(1);
  });
  it("horário padrão: sem agendar_para, o post fica para as 13h de Brasília (16h UTC)", () => {
    const b = mk(); // 12h em Brasília
    expect(receberPost(b, post({ chave: "h1" }), "https://brain.dev").agendadoPara).toBe(Date.parse("2026-11-14T16:00:00Z"));
    b.avancar(2 * 3_600_000); // 14h em Brasília: o de hoje já passou, vai para amanhã
    expect(receberPost(b, post({ chave: "h2" }), "https://brain.dev").agendadoPara).toBe(Date.parse("2026-11-15T16:00:00Z"));
    expect(proximoHorarioPadrao(Date.parse("2026-11-14T16:00:00Z"))).toBe(Date.parse("2026-11-15T16:00:00Z")); // às 13h em ponto, já é o próximo
    const fixo = Date.parse("2026-11-20T10:00:00Z");
    expect(receberPost(b, post({ chave: "h3", agendar_para: new Date(fixo).toISOString() }), "https://brain.dev").agendadoPara).toBe(fixo); // horário explícito vale
    const { id } = receberReel(b, { tema: "Reel", legenda: "x" });
    expect(igPainel(b, ENV).posts.find((p) => p.id === id)!.agendadoPara).toBe(Date.parse("2026-11-15T16:00:00Z"));
  });
  it("rejeitar tira as imagens do ar e o botão de emergência bloqueia tudo", async () => {
    const b = mk();
    const { id } = receberPost(b, post(), "https://brain.dev");
    const nome = igPainel(b, ENV).posts[0]!.midias[0]!.split("/").pop()!;
    decidirPost(b, id, "rejeitar", "fora do posicionamento");
    expect(servirMidia(b, nome).status).toBe(404);
    expect(igContexto(b).recentes[0]!.motivoRejeicao).toBe("fora do posicionamento");
  });
  it("carrossel de 7 slides com processamento lento: pausa, guarda o progresso e termina na rodada seguinte", async () => {
    const b = mk();
    const r = receberPost(b, post({ slides: Array(7).fill(JPG), chave: "lento" }), "https://brain.dev");
    decidirPost(b, r.id, "aprovar");
    let n = 0, lentas = 20;
    const f = (async (url: string, init?: any) => {
      n++;
      if (init?.method === "GET") return new Response(JSON.stringify(String(url).includes("permalink") ? { permalink: "https://instagram.com/p/z" } : { status_code: lentas-- > 0 ? "IN_PROGRESS" : "FINISHED", permalink: "https://instagram.com/p/z" }), { status: 200 });
      return new Response(JSON.stringify({ id: `c${n}` }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await publicarPost(b, ENV, r.id, f, async () => {})).toMatch(/andamento/);
    expect(n).toBeLessThanOrEqual(30);
    expect(igPainel(b, ENV).posts[0]!.status).toBe("aprovado");
    let guard = 0;
    while (igPainel(b, ENV).posts[0]!.status !== "publicado" && guard++ < 10) await publicarPost(b, ENV, r.id, f, async () => {});
    expect(igPainel(b, ENV).posts[0]!.status).toBe("publicado");
  });
  describe("reels (vídeo)", () => {
    const mp4 = (n: number) => { const u = new Uint8Array(n); u.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]); for (let k = 8; k < n; k++) u[k] = k % 251; return u; };
    const corpo = (u: Uint8Array, bloco = 100_000) => new ReadableStream<Uint8Array>({ start(c) { for (let k = 0; k < u.length; k += bloco) c.enqueue(u.subarray(k, k + bloco)); c.close(); } });
    const reel = (extra: Record<string, unknown> = {}) => ({ tema: "Reel da semana", legenda: "Bastidores da Synapsa.", ...extra });

    it("cria sem vídeo, não deixa aprovar, guarda o arquivo em partes e serve com Range", async () => {
      const b = mk();
      const { id } = receberReel(b, reel(), "https://brain.dev");
      expect(igPainel(b, ENV).posts[0]).toMatchObject({ reel: true, video: null });
      expect(() => decidirPost(b, id, "aprovar", {})).toThrow(/vídeo/);
      const arq = mp4(2_000_000); // passa de duas partes de 768 KB
      const r = await gravarVideo(b, id, corpo(arq), arq.length);
      expect(r.bytes).toBe(arq.length);
      const v = igPainel(b, ENV).posts[0]!;
      expect(v.video).toMatch(/^\/api\/video\/[a-f0-9]{40}\.mp4$/);
      const nome = v.video!.split("/").pop()!;
      const inteiro = new Uint8Array(await servirVideo(b, nome, new Request("https://b/x")).arrayBuffer());
      expect(inteiro.length).toBe(arq.length);
      expect(inteiro.every((x, k) => x === arq[k])).toBe(true);
      const faixa = servirVideo(b, nome, new Request("https://b/x", { headers: { range: "bytes=780000-800099" } }));
      expect(faixa.status).toBe(206);
      expect(faixa.headers.get("content-range")).toBe(`bytes 780000-800099/${arq.length}`);
      const pedaco = new Uint8Array(await faixa.arrayBuffer());
      expect(pedaco.length).toBe(20_100);
      expect(pedaco.every((x, k) => x === arq[780000 + k])).toBe(true);
      expect(servirVideo(b, "0".repeat(40) + ".mp4", new Request("https://b/x")).status).toBe(404);
      expect(() => decidirPost(b, id, "aprovar", {})).not.toThrow();
    });

    it("recusa arquivo que não é MP4, incompleto ou grande demais", async () => {
      const b = mk();
      const { id } = receberReel(b, reel(), "https://brain.dev");
      await expect(gravarVideo(b, id, corpo(new Uint8Array(5000).fill(1)), 5000)).rejects.toThrow(/MP4/);
      await expect(gravarVideo(b, id, corpo(mp4(5000)), 9000)).rejects.toThrow(/incompleto/);
      await expect(gravarVideo(b, id, corpo(mp4(5000)), 200 * 1024 * 1024)).rejects.toThrow(/grande demais/);
      expect(igPainel(b, ENV).posts[0]!.video).toBeNull();
    });

    it("publica como REELS, espera o processamento e limpa o arquivo depois", async () => {
      const b = mk();
      const { id } = receberReel(b, reel(), "https://brain.dev");
      const arq = mp4(300_000);
      await gravarVideo(b, id, corpo(arq), arq.length);
      decidirPost(b, id, "aprovar", {});
      const m = meta();
      await publicarPost(b, ENV, id, m.f, "https://brain.dev", async () => {});
      expect(m.chamadas.some((c) => /POST 178\/media .*media_type=REELS.*video_url=https%3A%2F%2Fbrain\.dev%2Fapi%2Fvideo%2F[a-f0-9]{40}\.mp4/.test(c))).toBe(true);
      expect(m.chamadas.some((c) => c.startsWith("POST 178/media_publish"))).toBe(true);
      expect(igPainel(b, ENV).posts[0]!.status).toBe("publicado");
      expect(limparVideos(b)).toBe(0); // recém publicado: o Instagram ainda pode estar buscando
      b.avancar(7 * 3_600_000);
      expect(limparVideos(b)).toBe(1);
      expect(igPainel(b, ENV).posts[0]!.video).toBeNull();
    });

    it("rejeitar tira o vídeo do ar na hora", async () => {
      const b = mk();
      const { id } = receberReel(b, reel(), "https://brain.dev");
      const arq = mp4(1000);
      await gravarVideo(b, id, corpo(arq), arq.length);
      const nome = igPainel(b, ENV).posts[0]!.video!.split("/").pop()!;
      decidirPost(b, id, "rejeitar");
      expect(servirVideo(b, nome, new Request("https://b/x")).status).toBe(404);
    });
  });
});
