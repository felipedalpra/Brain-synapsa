import { describe, expect, it } from "vitest";
import { CENARIOS, PLANO27_PADRAO, calcularPlano27, mesclarPlano27 } from "../src/fin-plano27";

describe("plano 2027", () => {
  it("fecha cada trimestre no volume da planilha", () => {
    const r = calcularPlano27(PLANO27_PADRAO, "realista");
    expect(r.meses).toHaveLength(12);
    expect(r.meses[2]!.autonomos).toBe(25);
    expect(r.meses[11]!.autonomos).toBe(120);
    expect(r.meses[11]!.clinicas).toBe(25);
    expect(r.meses[11]!.colaboradores).toBe(500);
  });
  it("MRR de dezembro bate com a meta da planilha no realista", () => {
    const r = calcularPlano27(PLANO27_PADRAO, "realista");
    expect(r.trimestres).toHaveLength(4);
    expect(r.anual.mrrDezembro).toBeGreaterThan(20000);
    expect(Math.abs(r.meta.difMrr)).toBeLessThan(3000);
  });
  it("aporte não confirmado fica fora do caixa", () => {
    const a = calcularPlano27(PLANO27_PADRAO, "conservador");
    const b = calcularPlano27({ ...PLANO27_PADRAO, caixa: { ...PLANO27_PADRAO.caixa, aporteConfirmado: true } }, "conservador");
    expect(b.anual.caixaDezembro - a.anual.caixaDezembro).toBeCloseTo(20000, 2);
    expect(a.pendencias.some((x) => x.includes("Aporte"))).toBe(true);
  });
  it("valida entradas e ignora campos desconhecidos", () => {
    expect(() => mesclarPlano27(PLANO27_PADRAO, { ticket: { autonomo: -1 } })).toThrow();
    const p = mesclarPlano27(PLANO27_PADRAO, { ticket: { autonomo: 99 }, lixo: 1 });
    expect(p.ticket.autonomo).toBe(99);
    expect(CENARIOS.every((c) => calcularPlano27(p, c).meses.length === 12)).toBe(true);
  });
});
