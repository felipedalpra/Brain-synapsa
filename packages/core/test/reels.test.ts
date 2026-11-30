import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { parecidos, receberReels, reelsContexto } from "../src/reels";
import { itensDa } from "../src/planejamento";

const novo = () => new Brain(openDb(":memory:"), () => Date.UTC(2026, 10, 30, 0, 30)); // domingo 29/11, 21h30 em Brasília
const roteiro = "Categoria: educação\nGancho: x\nCorpo: y";

describe("reels da semana", () => {
  it("planeja a segunda-feira seguinte ao domingo", () => {
    expect(reelsContexto(novo()).semana).toBe("2026-11-30");
  });
  it("grava o reel com roteiro nas notas e barra título repetido ou parecido", () => {
    const b = novo();
    const r1 = receberReels(b, { reels: [{ dia: 0, titulo: "Agenda cheia é sinal de crescimento?", categoria: "educação", roteiro }] });
    expect(r1.criados).toBe(1);
    const it = itensDa(b, "2026-11-30");
    expect(it[0]).toMatchObject({ tipo: "post", formato: "reel", dia: 0, notas: roteiro });
    const r2 = receberReels(b, { semana: "2026-12-07", reels: [{ dia: 0, titulo: "Agenda cheia: sinal de crescimento?", categoria: "educação", roteiro }, { dia: 1, titulo: "Como precificar a sessão", categoria: "educação", roteiro }] });
    expect(r2.criados).toBe(1);
    expect(r2.rejeitados[0]!.motivo).toMatch(/parecido/);
  });
  it("barra categoria inválida e texto com promoção", () => {
    const b = novo();
    const r = receberReels(b, { reels: [{ dia: 0, titulo: "A", categoria: "humor", roteiro }, { dia: 1, titulo: "Cupom de desconto só hoje para psicólogos", categoria: "conversão", roteiro: "Aproveite o desconto, só hoje!" }] });
    expect(r.criados).toBe(0);
    expect(r.rejeitados).toHaveLength(2);
  });
  it("títulos de outras palavras não são parecidos", () => {
    expect(parecidos("Nem toda falta é problema de agenda", "Quando abrir CNPJ")).toBe(false);
  });
});
