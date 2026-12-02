import { describe, expect, it } from "vitest";
import { mapaPainel, removerLigacao, removerNo, salvarLigacao, salvarNo } from "../src/mapa";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";

const novoBrain = () => { const b = new Brain(openDb(":memory:"), () => Date.parse("2026-12-02T14:00:00Z")); seedKnownFacts(b); return b; };

describe("Mapa", () => {
  it("semeia as quatro verticais uma vez e não semeia de novo depois de apagar", () => {
    const brain = novoBrain();
    const m = mapaPainel(brain);
    const verticais = m.nos.filter((n) => n.tipo === "vertical").map((n) => n.titulo);
    expect(verticais).toEqual(["Synapsa Autônomos", "Synapsa Clínicas", "Synapsa Empresas", "Synapsa Pacientes"]);
    expect(m.nos.length).toBeGreaterThan(30);
    for (const l of m.ligacoes) { expect(m.nos.some((n) => n.id === l.de)).toBe(true); expect(m.nos.some((n) => n.id === l.para)).toBe(true); }
    expect(mapaPainel(brain).nos.length).toBe(m.nos.length);
    for (const n of m.nos) removerNo(brain, n.id);
    expect(mapaPainel(brain).nos.length).toBe(0);
  });

  it("cria, edita só o que mandou, liga sem repetir e apaga levando as ligações", () => {
    const brain = novoBrain();
    mapaPainel(brain);
    const a = salvarNo(brain, { titulo: "Ideia nova", tipo: "ideia", x: 10, y: 20 });
    const b = salvarNo(brain, { titulo: "Filho", ligarA: a, rotuloLigacao: "nasce de" });
    let m = mapaPainel(brain);
    expect(m.ligacoes.filter((l) => l.de === a && l.para === b).length).toBe(1);
    salvarNo(brain, { id: a, x: 300 });
    const n = mapaPainel(brain).nos.find((x) => x.id === a)!;
    expect(n.x).toBe(300); expect(n.y).toBe(20); expect(n.titulo).toBe("Ideia nova");
    const l1 = salvarLigacao(brain, { de: b, para: a });
    expect(l1).toBe(m.ligacoes.find((l) => l.de === a && l.para === b)!.id);
    expect(() => salvarLigacao(brain, { de: a, para: a })).toThrow();
    expect(() => salvarNo(brain, { titulo: "x", tipo: "inexistente" })).toThrow();
    expect(() => salvarNo(brain, { id: a, titulo: "  " })).toThrow();
    removerLigacao(brain, l1);
    salvarLigacao(brain, { de: a, para: b });
    removerNo(brain, a);
    m = mapaPainel(brain);
    expect(m.ligacoes.some((l) => l.de === a || l.para === a)).toBe(false);
  });
});
