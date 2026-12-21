import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { publicoDe, receberReels, reelsContexto } from "../src/reels";

const mk = () => { const b = new Brain(openDb(":memory:"), () => Date.parse("2026-12-20T15:00:00Z")); seedKnownFacts(b); return b; };
const rot = (linha: string) => `${linha}\n\nCENA 1 (0 a 3 s): tela | Fala: "x" | Texto na tela: "y"`;

describe("reels: público B2B e B2C", () => {
  it("lê o público da primeira linha; sem a marca é B2B", () => {
    expect(publicoDe("Categoria: educação · Público: B2C · Formato: cena POV")).toBe("b2c");
    expect(publicoDe("Categoria: educação · Público: B2B · Formato: demo em tela")).toBe("b2b");
    expect(publicoDe("Categoria: educação · Formato: demo em tela")).toBe("b2b");
    expect(publicoDe("Categoria: educação\nCENA 1: fala sobre Público: B2C")).toBe("b2b");
  });
  it("o contexto conta os reels por público nas últimas 4 semanas", () => {
    const b = mk();
    receberReels(b, { semana: "2026-12-14", reels: [
      { dia: 0, titulo: "Fechar o mês do consultório sem planilha", categoria: "educação", roteiro: rot("Categoria: educação · Público: B2B · Formato: demo em tela") },
      { dia: 1, titulo: "Como é a primeira sessão de terapia na prática", categoria: "educação", roteiro: rot("Categoria: educação · Público: B2C · Formato: cena POV") },
      { dia: 2, titulo: "Prontuário fechado antes do próximo paciente", categoria: "conversão", roteiro: rot("Categoria: conversão · Formato: demo em tela") },
    ] });
    const c = reelsContexto(b, "2026-12-21");
    expect(c.publicoNasUltimas4Semanas).toEqual({ b2b: 2, b2c: 1 });
    expect(c.reelsJaFeitosOuPlanejados.find((r) => r.titulo.startsWith("Como é a primeira"))?.publico).toBe("b2c");
  });
});
