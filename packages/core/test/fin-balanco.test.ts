import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { salvarFiscal } from "../src/fin-dre-oficial";
import { balancoOficial, salvarBalancoConfig } from "../src/fin-balanco";
import { finAddExtrato } from "../src/fin";

const T = Date.parse("2026-12-06T15:00:00Z");
const mk = () => { const b = new Brain(openDb(":memory:"), () => T); seedKnownFacts(b); return b; };

describe("Balanço e balancete", () => {
  it("sem dados fiscais, avisa", () => {
    expect((balancoOficial(mk().db, T) as any).vazio).toBe(true);
  });

  it("fecha em todos os meses, com a diferença a conciliar explícita", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-07", receita: 448, irpj: 17.36, csll: 10.42, cofins: 9.79, pis: 2.12, cpp: 20.03, iss: 9.72 });
    salvarFiscal(b.db, T, { mes: "2026-08", receita: 699, irpj: 27.09, csll: 16.25, cofins: 15.28, pis: 3.3, cpp: 31.26, iss: 15.17 });
    finAddExtrato(b.db, T, [{ data: "2026-07-10", descricao: "PIX cliente", valor: 300 }, { data: "2026-08-12", descricao: "Tarifa", valor: -10 }]);
    const r = balancoOficial(b.db, T) as any;
    expect(r.vazio).toBe(false);
    expect(r.fecha.every(Boolean)).toBe(true);
    const l = (nome: string) => r.balanco.find((x: any) => x.label.startsWith(nome));
    expect(l("Banco Inter").valores.slice(0, 2)).toEqual([300, 290]);
    expect(l("Total do ativo").valores).toEqual(l("Total do passivo + patrimônio líquido").valores);
    const das = l("Simples Nacional");
    expect(das.valores[0]).toBe(69.44); // DAS de julho ainda não pago
    expect(l("Capital social").valores[0]).toBe(1000);
    expect(l("(-) Capital a integralizar").valores[0]).toBe(-1000);
    // balancete: soma dos saldos de todas as contas é zero em cada mês
    for (let i = 0; i < r.meses.length; i++) expect(Math.abs(r.balancete.reduce((t: number, c: any) => t + c.meses[i].final, 0))).toBeLessThan(0.005);
  });

  it("capital integralizado zera a conta redutora e valida o limite", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 447 });
    salvarBalancoConfig(b.db, { capitalIntegralizado: 1000 });
    const r = balancoOficial(b.db, T) as any;
    expect(r.balanco.find((x: any) => x.label.startsWith("(-) Capital")).valores[0]).toBe(0);
    expect(() => salvarBalancoConfig(b.db, { capitalIntegralizado: 5000 })).toThrow();
  });
});
