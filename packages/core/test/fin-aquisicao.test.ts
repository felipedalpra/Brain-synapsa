import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { run } from "../src/sql";
import { aquisicaoPainel, removerCampanha, salvarCampanha, vincular } from "../src/fin-aquisicao";

const T0 = Date.parse("2026-11-30T21:00:00Z");
const mk = () => { const b = new Brain(openDb(":memory:"), () => T0); seedKnownFacts(b); return b; };

function cenario() {
  const b = mk();
  run(b.db, "insert or replace into subscriptions (source, external_id, label, list_price_brl, effective_price_brl, status, origin, updated_at) values ('pix', 'pix-9f', 'Mirelle Ferreira', 119, 49, 'active', 'informado', ?)", T0);
  for (const [d, desc] of [["2026-08-26", "Pix recebido - Mirelle(cliente individual)"], ["2026-09-29", "Pix recebido - Mirelle(cliente individual)"], ["2026-10-28", "Pix recebido - Mirelle(cliente individual)"], ["2026-11-30", "Boleto de cobrança recebido - Mirelle Ferreira"], ["2026-10-02", "Pix recebido - Outra Pessoa"]] as const)
    run(b.db, "insert into fin_extrato (data, descricao, valor, categoria, fonte, hash, criado_em) values (?, ?, 49, null, 'importado', ?, ?)", d, desc, `${d}${desc}`, T0);
  return b;
}

describe("aquisição e unit economics", () => {
  it("webinar de R$ 50 com uma cliente: CAC, receita realizada, ROI e aviso de amostra pequena", () => {
    const b = cenario();
    const id = salvarCampanha(b, { nome: "Webinar 26/08", canal: "webinar", data: "2026-08-26", gasto: 50 });
    vincular(b, { assinatura: "pix:pix-9f", campanhaId: id, padrao: "Mirelle", inicio: "2026-08-26" });
    const p = aquisicaoPainel(b);
    const c = p.campanhas[0]!;
    expect(c.clientes).toBe(1);
    expect(c.cac).toBe(50);
    expect(c.receitaRealizada).toBe(196);
    expect(c.lista[0]!.pagamentos).toHaveLength(4);
    expect(c.resultado).toBe(146);
    expect(c.roiPct).toBe(292);
    expect(c.paybackMeses).toBe(1);
    expect(c.amostraPequena).toBe(true);
    expect(p.geral.cacGeral).toBe(50);
    expect(p.geral.amostraPequena).toBe(true);
    expect(p.notas.join(" ")).toMatch(/anedota/);
    expect(p.semVinculo.some((x) => x.assinatura === "pix:pix-9f")).toBe(false);
  });
  it("sem cancelamento usa a premissa de churn e diz isso; valida entradas e remove campanha", () => {
    const b = cenario();
    const p = aquisicaoPainel(b);
    expect(p.saude.churnMedido).toBe(false);
    expect(p.saude.ltv).toBeGreaterThan(0);
    expect(p.notas.join(" ")).toMatch(/premissas/);
    expect(() => salvarCampanha(b, { nome: "", canal: "webinar", data: "2026-08-26", gasto: 1 })).toThrow(/nome/);
    expect(() => salvarCampanha(b, { nome: "x", canal: "webinar", data: "26/08", gasto: 1 })).toThrow(/data/i);
    expect(() => salvarCampanha(b, { nome: "x", canal: "webinar", data: "2026-08-26", gasto: -1 })).toThrow(/gasto/);
    const id = salvarCampanha(b, { nome: "Teste", canal: "anúncio", data: "2026-11-01", gasto: 100 });
    vincular(b, { assinatura: "pix:pix-9f", campanhaId: id });
    expect(aquisicaoPainel(b).campanhas[0]!.clientes).toBe(1);
    removerCampanha(b, id);
    expect(aquisicaoPainel(b).campanhas).toHaveLength(0);
    expect(() => vincular(b, { assinatura: "pix:nao-existe", campanhaId: id })).toThrow();
  });
});
