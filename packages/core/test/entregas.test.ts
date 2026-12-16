import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { diasUteis, entAcao, entPainel, somaUteis } from "../src/entregas";

let T = Date.parse("2026-12-10T15:00:00Z"); // quinta, 12h em Brasília
const mk = () => { const b = new Brain(openDb(":memory:"), () => T); seedKnownFacts(b); return b; };

describe("dias úteis", () => {
  it("pula fim de semana e feriado nacional", () => {
    expect(somaUteis("2026-12-07", 5)).toBe("2026-12-14"); // cronograma do CDH
    expect(somaUteis("2026-07-31", 20)).toBe("2026-08-28"); // implementação da Antera
    expect(somaUteis("2026-12-24", 1)).toBe("2026-12-28"); // 25/12 é feriado
    expect(diasUteis("2026-12-10", "2026-12-14")).toBe(2);
    expect(diasUteis("2026-12-14", "2026-12-10")).toBe(-2);
    expect(diasUteis("2026-12-10", "2026-12-10")).toBe(0);
  });
});

describe("entregas", () => {
  it("traz CDH em andamento, Antera entregue e Jéssica em onboarding", () => {
    const p = entPainel(mk());
    expect(p.projetos.map((x) => [x.cliente, x.status])).toEqual([["CDH", "andamento"], ["Clínica da Jéssica", "andamento"], ["Antera", "entregue"]]);
    const cdh = p.projetos[0]!;
    expect(cdh.limite).toBe(somaUteis("2026-12-07", 60));
    expect(cdh.diasRestantes).toBe(diasUteis("2026-12-10", cdh.limite!));
    expect(cdh.situacao).toBe("ok");
    expect(cdh.estagio).toBe("Reuniões e escopo (etapa 1)");
    expect(cdh.aReceber).toBe(500);
    expect(p.projetos[2]).toMatchObject({ situacao: "entregue", progresso: { feitos: 3, total: 3 }, aReceber: 0 });
    expect(p.resumo).toMatchObject({ andamento: 2, entregues: 1, aReceber: 615 });
  });
  it("concluir marco avança o estágio e o progresso; o seed não volta depois de apagar", () => {
    const b = mk();
    let p = entPainel(b);
    p = entAcao(b, { acao: "marco_status", id: p.projetos[0]!.marcos[0]!.id, status: "concluido" });
    expect(p.projetos[0]!.progresso.feitos).toBe(1);
    expect(p.projetos[0]!.estagio).toBe("Cronograma acordado com a clínica");
    p = entAcao(b, { acao: "marco_remover", id: p.projetos[0]!.marcos[1]!.id });
    expect(entPainel(b).projetos[0]!.progresso.total).toBe(p.projetos[0]!.progresso.total);
  });
  it("pausar o relógio estende o limite pelos dias úteis parados", () => {
    const b = mk();
    const base = entPainel(b).projetos[0]!.limite!;
    entAcao(b, { acao: "pausar", projeto: "cdh" });
    T = Date.parse("2026-12-17T15:00:00Z"); // 5 dias úteis depois
    const p = entAcao(b, { acao: "retomar", projeto: "cdh" }).projetos[0]!;
    expect(p.pausaUteis).toBe(5);
    expect(p.pausadoDesde).toBeNull();
    expect(p.limite).toBe(somaUteis("2026-12-07", 65));
    expect(p.limite! > base).toBe(true);
  });
  it("atraso e atenção do prazo; validações", () => {
    const b = mk();
    entAcao(b, { acao: "inicio", projeto: "cdh", inicio: "2026-09-01" });
    expect(entPainel(b).projetos[0]!.situacao).toBe("atrasado");
    const ini = "2026-09-24", lim = somaUteis(ini, 60), hoje = "2026-12-17";
    entAcao(b, { acao: "inicio", projeto: "cdh", inicio: ini });
    const p = entPainel(b).projetos[0]!;
    expect(p.diasRestantes).toBe(diasUteis(hoje, lim));
    expect(p.situacao).toBe(p.diasRestantes! < 0 ? "atrasado" : p.diasRestantes! <= 5 ? "atencao" : "ok");
    expect(p.situacao).not.toBe("ok");
    expect(() => entAcao(b, { acao: "inicio", projeto: "cdh", inicio: "ontem" })).toThrow(/Data/);
    expect(() => entAcao(b, { acao: "marco_status", id: "x", status: "concluido" })).toThrow(/Marco/);
    expect(entAcao(b, { acao: "entregue", projeto: "cdh" }).projetos.find((x) => x.id === "cdh")!.situacao).toBe("entregue");
  });
});
