import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { dreOficial, removerFiscal, salvarFiscal } from "../src/fin-dre-oficial";
import { finAddConta } from "../src/fin";

const T = Date.parse("2026-12-06T15:00:00Z");
const mk = () => { const b = new Brain(openDb(":memory:"), () => T); seedKnownFacts(b); return b; };

describe("DRE oficial (CPC 26)", () => {
  it("sem dados fiscais, avisa em vez de inventar", () => {
    const r = dreOficial(mk().db, T) as any;
    expect(r.vazio).toBe(true);
  });

  it("usa a receita declarada, soma o DAS por tributo e marca o mês sem declaração como provisório", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-07", receita: 448, irpj: 17.36, csll: 10.42, cofins: 9.79, pis: 2.12, cpp: 20.03, iss: 9.72 });
    salvarFiscal(b.db, T, { mes: "2026-08", receita: 699, irpj: 27.09, csll: 16.25, cofins: 15.28, pis: 3.3, cpp: 31.26, iss: 15.17 });
    const r = dreOficial(b.db, T) as any;
    expect(r.vazio).toBe(false);
    expect(r.meses.map((m: any) => m.mes)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(r.meses.map((m: any) => m.status)).toEqual(["declarado", "declarado", "provisorio", "provisorio", "provisorio"]);
    const l = (nome: string) => r.linhas.find((x: any) => x.label.startsWith(nome));
    expect(l("Receita bruta").valores.slice(0, 2)).toEqual([448, 699]);
    expect(l("(-) Deduções").valores.slice(0, 2)).toEqual([69.44, 108.35]);
    expect(l("Receita líquida").valores.slice(0, 2)).toEqual([378.56, 590.65]);
    expect(l("Lucro bruto").valores[0]).toBe(378.56);
    expect(l("IRPJ").valores[0]).toBe(17.36);
  });

  it("estima o DAS de mês não declarado a 15,5% e mostra a diferença para o Brain na conciliação", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 447, irpj: 17.32, csll: 10.39, cofins: 9.77, pis: 2.11, cpp: 19.99, iss: 9.7 });
    finAddConta(b.db, T, { tipo: "receber", descricao: "Assinatura teste", categoria: "Recorrência (Mensalidade)", vencimento: "2026-11-10", valor: 1000, recorrenciaMeses: 1 } as never);
    const r = dreOficial(b.db, T) as any;
    const nov = r.meses.findIndex((m: any) => m.mes === "2026-11");
    const rec = r.linhas.find((x: any) => x.label.startsWith("Receita bruta")).valores[nov];
    const das = r.linhas.find((x: any) => x.label.startsWith("(-) Deduções")).valores[nov];
    expect(rec).toBeGreaterThanOrEqual(1000);
    expect(das).toBe(Math.round(rec * 0.155 * 100) / 100);
    expect(r.conciliacao.declarada[0]).toBe(447);
    expect(r.conciliacao.diferenca[nov]).toBeNull();
  });

  it("valida o mês e os valores, e remove", () => {
    const b = mk();
    expect(() => salvarFiscal(b.db, T, { mes: "07/2026", receita: 1 })).toThrow(/AAAA-MM/);
    expect(() => salvarFiscal(b.db, T, { mes: "2026-07", receita: -5 })).toThrow(/inválido/);
    expect(() => salvarFiscal(b.db, T, { mes: "2026-07" })).toThrow(/Falta/);
    salvarFiscal(b.db, T, { mes: "2026-07", receita: 10 });
    removerFiscal(b.db, "2026-07");
    expect((dreOficial(b.db, T) as any).vazio).toBe(true);
  });
});
