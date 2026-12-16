import { describe, expect, it } from "vitest";
import { Brain } from "../src/brain";
import { openDb } from "../src/node-db";
import { seedKnownFacts } from "../src/seed";
import { planAcao, planPainel } from "../src/planejamento";
import { mapaLer, mapaPainel } from "../src/mapa";
import { reuniaoDetalhe, reunioesAcao, reunioesIngerir, reunioesPainel, reunioesResumo, verReunioes } from "../src/reunioes";

const T0 = Date.parse("2026-12-10T20:30:00Z");
const mk = () => { const b = new Brain(openDb(":memory:"), () => T0); seedKnownFacts(b); return b; };
const kick = { id: "DXoe", titulo: "Synapsa & CDH | Kickoff", em: "2026-12-09T20:59:54.000Z", duracaoSegundos: 3728, participantes: ["Juliana Carriço", "Felipe Dalpra"], tipo: "cliente", cliente: "CDH", resumo: "Cronograma de 10 semanas.", url: "https://app.tactiq.io/x",
  itens: [{ tipo: "tarefa", texto: "Preparar lista de documentos que o CDH deve enviar", responsavel: "Felipe Dalpra" }, { tipo: "decisao", texto: "Número de WhatsApp dedicado migra para a plataforma" }, { tipo: "ideia", texto: "Relatório de receita por convênio" }] };

describe("reuniões", () => {
  it("ingere sem duplicar e sem desfazer o que já foi aprovado", () => {
    const b = mk();
    expect(reunioesIngerir(b, { reunioes: [kick] })).toEqual({ novas: 1, atualizadas: 0, itensNovos: 3 });
    const p = reunioesPainel(b);
    expect(p.resumo).toMatchObject({ reunioes: 1, paraAprovar: 3 });
    reunioesAcao(b, { acao: "item_status", id: p.propostas[0]!.id, status: "descartado" });
    expect(reunioesIngerir(b, { reunioes: [{ ...kick, resumo: "Resumo novo" }] })).toEqual({ novas: 0, atualizadas: 1, itensNovos: 0 });
    expect(reunioesPainel(b).resumo.paraAprovar).toBe(2);
    expect(reuniaoDetalhe(b, "DXoe").resumo).toBe("Resumo novo");
  });
  it("cada item mostra a etapa: aguardando, na fila ou concluída no Planejamento, no Mapa e descartado", () => {
    const b = mk(); mapaPainel(b);
    reunioesIngerir(b, { reunioes: [kick] });
    const ps = reunioesPainel(b).propostas, tarefa = ps.find((x) => x.tipo === "tarefa")!, decisao = ps.find((x) => x.tipo === "decisao")!, ideia = ps.find((x) => x.tipo === "ideia")!;
    const etapas = () => Object.fromEntries(reunioesPainel(b).reunioes[0]!.itens.map((i) => [i.tipo, i.etapa]));
    expect(etapas()).toEqual({ tarefa: "aguardando", decisao: "aguardando", ideia: "aguardando" });
    reunioesAcao(b, { acao: "item_status", id: tarefa.id, status: "aprovado" });
    reunioesAcao(b, { acao: "item_status", id: decisao.id, status: "aprovado" });
    reunioesAcao(b, { acao: "item_status", id: ideia.id, status: "descartado" });
    expect(etapas()).toEqual({ tarefa: "na fila", decisao: "no Mapa", ideia: "descartado" });
    const t = planPainel(b).tarefas.find((x) => x.titulo.startsWith("Preparar lista"))!;
    planAcao(b, { acao: "status", id: t.id, status: "concluida" });
    expect(etapas().tarefa).toBe("concluída");
  });
  it("aprovar tarefa cria no Planejamento; decisão entra na nota do cliente no Mapa", () => {
    const b = mk(); mapaPainel(b);
    reunioesIngerir(b, { reunioes: [kick] });
    const ps = reunioesPainel(b).propostas, tarefa = ps.find((x) => x.tipo === "tarefa"), decisao = ps.find((x) => x.tipo === "decisao");
    reunioesAcao(b, { acao: "item_status", id: tarefa!.id, status: "aprovado" });
    expect(planPainel(b).tarefas.map((t) => t.titulo)).toContain("Preparar lista de documentos que o CDH deve enviar");
    reunioesAcao(b, { acao: "item_status", id: decisao!.id, status: "aprovado" });
    const cdh = (mapaLer(b, { busca: "CDH" }) as { pontos: { titulo: string; notas: string }[] }).pontos.find((x) => x.titulo === "CDH")!;
    expect(cdh.notas).toContain("Decisão: Número de WhatsApp dedicado");
    expect(reunioesPainel(b).resumo.aprovados).toBe(2);
    expect(() => reunioesAcao(b, { acao: "item_editar", id: tarefa!.id, texto: "x" })).toThrow(/não aprovado/);
  });
  it("Jarvis acha por trecho da transcrição e resume as recentes; validações", () => {
    const b = mk();
    reunioesIngerir(b, { reunioes: [{ ...kick, transcricao: "Felipe: o vesting reverso fica em quarenta e oito meses" }] });
    expect(verReunioes(b, { busca: "VESTING" })).toMatchObject({ total: 1 });
    expect(verReunioes(b, { busca: "inexistente" })).toHaveProperty("aviso");
    expect(reunioesResumo(b)).toBe("09/12/2026 CDH: Synapsa & CDH | Kickoff");
    expect(reunioesPainel(b).reunioes[0]!.temTranscricao).toBe(true);
    expect(() => reunioesIngerir(b, { reunioes: [{ id: "a" }] })).toThrow(/id, título e data/);
    expect(() => reunioesIngerir(b, { reunioes: [] })).toThrow(/Nenhuma/);
    reunioesAcao(b, { acao: "remover", id: "DXoe" });
    expect(reunioesPainel(b).reunioes).toHaveLength(0);
  });
});
