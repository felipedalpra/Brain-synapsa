import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { salvarFiscal } from "../src/fin-dre-oficial";
import { finAddManual } from "../src/fin";
import { margemPorModo, modoConfig, modoDaReceita, salvarModoConfig } from "../src/fin-modo";
import { relatorioTexto, gerarRelatorios } from "../src/fin-relatorios";

const T = Date.parse("2026-12-06T15:00:00Z");
const mk = () => { const b = new Brain(openDb(":memory:"), () => T); seedKnownFacts(b); return b; };
const linha = (r: ReturnType<typeof margemPorModo>, modo: string, label: string) => {
  if (r.vazio) throw new Error("vazio");
  return r.modos.find((m) => m.modo === modo)!.linhas.find((l) => l.label.startsWith(label))!;
};

describe("Margem por modo", () => {
  it("sem dados fiscais, avisa", () => {
    expect(margemPorModo(mk().db, T).vazio).toBe(true);
  });

  it("separa receita, DAS, custo direto e rateio entre autônomo e clínica", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 1000, irpj: 50, csll: 20, cofins: 30, pis: 10, cpp: 40, iss: 10 }); // DAS 160
    salvarModoConfig(b.db, { clinicas: ["Antera"], custos: [{ padrao: "stripe", modo: "autonomo" }] });
    finAddManual(b.db, T, { data: "2026-10-05", descricao: "Henrique (Stripe)", valor: 300, categoria: "Recorrência (Mensalidade)" });
    finAddManual(b.db, T, { data: "2026-10-05", descricao: "Antera", valor: 600, categoria: "Recorrência (Mensalidade)" });
    finAddManual(b.db, T, { data: "2026-10-06", descricao: "Implantação CDH", valor: 100, categoria: "Implementação/Setup" });
    finAddManual(b.db, T, { data: "2026-10-10", descricao: "Tarifa Stripe", valor: -20, categoria: "Custos Diretos (CMV)" });
    finAddManual(b.db, T, { data: "2026-10-11", descricao: "Hospedagem", valor: -50, categoria: "Tecnologia/Ferramentas" });
    const r = margemPorModo(b.db, T);
    expect(linha(r, "autonomo", "Receita bruta").valores[0]).toBe(300);
    expect(linha(r, "clinica", "Receita bruta").valores[0]).toBe(700);
    expect(linha(r, "clinica", "Da qual implantação").valores[0]).toBe(100);
    expect(linha(r, "autonomo", "(-) DAS").valores[0]).toBe(48); // 160 × 30%
    expect(linha(r, "autonomo", "(-) Custos diretos").valores[0]).toBe(20);
    expect(linha(r, "autonomo", "Margem de contribuição").valores[0]).toBe(232);
    expect(linha(r, "autonomo", "(-) Custos compartilhados").valores[0]).toBe(15); // 50 × 30%
    expect(linha(r, "clinica", "(-) Custos compartilhados").valores[0]).toBe(35);
    expect(linha(r, "clinica", "Resultado do modo").valores[0]).toBe(r.vazio ? 0 : 700 - 112 - 35);
  });

  it("classifica clientes por trecho do nome, sem acento nem maiúscula", () => {
    const cfg = { clinicas: ["clínica da jessica"] };
    expect(modoDaReceita(cfg, "CLINICA DA JESSICA", "Recorrência (Mensalidade)")).toBe("clinica");
    expect(modoDaReceita(cfg, "Mirelle (Stripe)", "Recorrência (Mensalidade)")).toBe("autonomo");
    expect(modoDaReceita(cfg, "qualquer", "Implementação/Setup")).toBe("clinica");
  });

  it("valida a configuração", () => {
    const b = mk();
    expect(() => salvarModoConfig(b.db, { custos: [{ padrao: "x", modo: "outro" }] })).toThrow();
    salvarModoConfig(b.db, { clinicas: ["A", "a ", "B"] });
    expect(modoConfig(b.db).clinicas).toEqual(["A", "a", "B"]);
  });

  it("vira relatório guardado e o Jarvis consegue ler", () => {
    const b = mk();
    salvarFiscal(b.db, T, { mes: "2026-10", receita: 447 });
    finAddManual(b.db, T, { data: "2026-10-05", descricao: "Mirelle", valor: 49, categoria: "Recorrência (Mensalidade)" });
    expect(gerarRelatorios(b.db, T, "manual", true).gerados).toContain("margem");
    const t = relatorioTexto(b.db, T, "margem");
    expect(t).toContain("Modo autônomo");
    expect(t).toContain("Modo clínica");
  });
});
