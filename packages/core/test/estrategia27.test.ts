import { describe, expect, it } from "vitest";
import { KPIS, INICIATIVAS, RISCOS, trimestreAtual } from "../src/estrategia27";

describe("estratégia 2027", () => {
  it("ids únicos e metas do realista batem com o plano", () => {
    for (const l of [KPIS, INICIATIVAS, RISCOS]) expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
    const k = (id: string) => KPIS.find((x) => x.id === id)!;
    expect(k("mrr").alvos).toEqual([4895, 11610, 17630, 23000]);
    expect(k("autonomos").alvos[3]).toBe(120);
    expect(k("clinicas").alvos[3]).toBe(25);
    expect(k("colaboradores").alvos[3]).toBe(500);
  });
  it("antes de 2027 mostra o Q1; durante, o trimestre certo", () => {
    expect(trimestreAtual(Date.UTC(2026, 11, 21, 20))).toEqual({ q: 1, antes: true });
    expect(trimestreAtual(Date.UTC(2027, 4, 10, 15)).q).toBe(2);
    expect(trimestreAtual(Date.UTC(2027, 10, 1, 15)).q).toBe(4);
  });
});

import { openDb } from "../src/node-db";
import { estrategia27Painel, estrategia27Salvar, estrategia27Resumo } from "../src/estrategia27";

describe("estratégia 2027 com banco", () => {
  const AGORA = Date.parse("2026-12-21T20:00:00Z");
  it("salva KPI manual, status e nível de risco, e valida entradas", () => {
    const db = openDb(":memory:");
    let p = estrategia27Painel(db, AGORA);
    expect(p.antesDe2027).toBe(true);
    expect(p.kpis.find((k) => k.id === "autonomos")!.atual).toBeNull();
    p = estrategia27Salvar(db, AGORA, { kpi: { id: "autonomos", valor: 8 } });
    expect(p.kpis.find((k) => k.id === "autonomos")!.atual).toBe(8);
    expect(p.kpis.find((k) => k.id === "autonomos")!.progresso).toBeCloseTo(8 / 25);
    p = estrategia27Salvar(db, AGORA, { iniciativa: { id: "cdh", status: "feito" } });
    expect(p.resumo.feitas).toBe(1);
    p = estrategia27Salvar(db, AGORA, { risco: { id: "caixa", nivel: "alto" } });
    expect(p.riscos.find((r) => r.id === "caixa")!.nivel).toBe("alto");
    expect(() => estrategia27Salvar(db, AGORA, { kpi: { id: "mrr", valor: 1 } })).toThrow();
    expect(() => estrategia27Salvar(db, AGORA, { iniciativa: { id: "cdh", status: "x" } })).toThrow();
    expect(estrategia27Resumo(db, AGORA)).toContain("Plano 2027");
  });
});
