import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { salvarFiscal } from "../src/fin-dre-oficial";
import { finAddExtrato } from "../src/fin";
import { definirRelatoriosAuto, gerarRelatorios, lerRelatorio, listarRelatorios } from "../src/fin-relatorios";
import { run } from "../src/sql";

const T = Date.parse("2026-12-06T15:00:00Z");
const mk = () => { const b = new Brain(openDb(":memory:"), () => T); seedKnownFacts(b); return b; };

describe("Relatórios financeiros", () => {
  it("sem dados fiscais, não gera nada", () => {
    expect(gerarRelatorios(mk().db, T, "automatico").gerados).toEqual([]);
  });

  it("guarda uma versão por tipo, só repete se o conteúdo mudou, e lê de volta", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-08", receita: 699, irpj: 27.09, csll: 16.25, cofins: 15.28, pis: 3.3, cpp: 31.26, iss: 15.17 });
    finAddExtrato(b.db, T, [{ data: "2026-08-02", descricao: "Pix recebido - Clinica", valor: 350 }, { data: "2026-08-24", descricao: "Pix recebido - Stripe(clientes)", valor: 83.5 }]);
    const a = gerarRelatorios(b.db, T, "automatico");
    expect(a.gerados.sort()).toEqual(["balancete", "balanco", "conciliacao", "dre", "margem"]);
    expect(gerarRelatorios(b.db, T, "automatico").gerados).toEqual([]);
    salvarFiscal(b.db, T, { mes: "2026-09", receita: 398 });
    expect(gerarRelatorios(b.db, T, "automatico").gerados.length).toBeGreaterThan(0);
    const l = listarRelatorios(b.db);
    const conc = l.tipos.find((t) => t.tipo === "conciliacao")!;
    expect(conc.versoes.length).toBe(2);
    const r = lerRelatorio(b.db, conc.versoes[0]!.id)!;
    const linha = (n: string) => r.linhas.find((x) => x.label.startsWith(n))!;
    expect(linha("(-) Repasses do Stripe").valores[0]).toBe(83.5);
    expect(linha("Pix, boleto e outros").valores[0]).toBe(350);
    expect(linha("Declarada sem Stripe menos Pix").valores[0]).toBe(349);
  });

  it("vendas do Stripe sem declaração viram receita a incluir e DAS adicional", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 447 });
    run(b.db, "insert into fin_stripe_fatura (id, cliente_id, nome, data, valor, atualizado_em) values ('in_1','cus_1','Henrique','2026-10-23',49,1)");
    gerarRelatorios(b.db, T, "manual");
    const id = listarRelatorios(b.db).tipos.find((t) => t.tipo === "conciliacao")!.versoes[0]!.id;
    const r = lerRelatorio(b.db, id)!;
    expect(r.linhas.find((x) => x.label.startsWith("DAS adicional"))!.valores[0]).toBe(7.6);
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 447, receitaStripe: 49 });
    gerarRelatorios(b.db, T, "manual");
    const id2 = listarRelatorios(b.db).tipos.find((t) => t.tipo === "conciliacao")!.versoes[0]!.id;
    const r2 = lerRelatorio(b.db, id2)!;
    expect(r2.linhas.find((x) => x.label.startsWith("Stripe não declarado"))!.valores[0]).toBe(0);
    expect(() => salvarFiscal(b.db, T, { mes: "2026-10", receita: 10, receitaStripe: 49 })).toThrow();
  });

  it("com a geração automática desligada, só o botão gera", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 447 });
    definirRelatoriosAuto(b.db, false);
    expect(gerarRelatorios(b.db, T, "automatico").gerados).toEqual([]);
    expect(gerarRelatorios(b.db, T, "manual", true).gerados.length).toBe(5);
  });
});

import { relatorioTexto } from "../src/fin-relatorios";
describe("Relatórios para o Jarvis", () => {
  it("lista o índice, lê a última versão em tabela e gera sob pedido", () => {
    const b = mk();
    expect(relatorioTexto(b.db, T)).toContain("ainda sem versão");
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 447, irpj: 17.32, csll: 10.39, cofins: 9.77, pis: 2.11, cpp: 19.99, iss: 9.7 });
    const t = relatorioTexto(b.db, T, "dre", true);
    expect(t).toContain("DRE contábil");
    expect(t).toContain("447,00");
    expect(relatorioTexto(b.db, T, "balanco")).toContain("Total do ativo");
    expect(relatorioTexto(b.db, T, "xyz")).toContain("Tipo desconhecido");
  });
});
