// @ts-nocheck
// Aba 2027: metas do trimestre, KPIs por pilar, o que precisa acontecer (iniciativas) e riscos. Fonte: Planejamento Estratégico 2027 v0.15.
import * as React from "react";
import { api } from "../api";
import { avisos } from "./Avisos";

const PILAR = { 1: "Crescimento e finanças", 2: "Captação de pacientes", 3: "Produto e inovação", 4: "Expansão do ecossistema", 5: "Excelência operacional" };
const STATUS = { a_fazer: "A fazer", andamento: "Em andamento", feito: "Feito", bloqueado: "Bloqueado" };
const fmt = (n, u) => (n === null || n === undefined ? "—" : u === "brl" ? `R$ ${n.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}` : u === "pct" ? `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

function Barra({ v, sentido }) {
  if (v === null) return <span className="muted">sem dado</span>;
  const ok = v >= 1;
  return (
    <div role="img" aria-label={`${Math.round(v * 100)}% da meta`} style={{ background: "var(--line, #ddd)", borderRadius: 4, height: 8, minWidth: 80 }}>
      <div style={{ width: `${Math.min(100, v * 100)}%`, height: 8, borderRadius: 4, background: ok ? "var(--good, #2e8b57)" : v >= 0.7 ? "var(--warn, #d9a400)" : "var(--bad, #c0392b)" }} />
    </div>
  );
}

export function Estrategia2027() {
  const [d, setD] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [cen, setCen] = React.useState("realista");
  const carregar = React.useCallback(() => { api.estrategia27().then((x) => { setD(x); setErro(null); }).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")); }, []);
  React.useEffect(carregar, [carregar]);
  const salvar = async (corpo, msg) => {
    try { setD(await api.estrategia27Salvar(corpo)); avisos.push({ kind: "ok", title: msg }); }
    catch (e) { avisos.push({ kind: "erro", title: "Não deu certo", text: e instanceof Error ? e.message : "Erro", sticky: true }); }
  };
  if (erro) return <p className="banner" role="alert">{erro}</p>;
  if (!d) return <p className="muted">Carregando o plano de 2027…</p>;
  const a = d.anual[cen];
  const pilares = [1, 2, 3, 4, 5];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="panel">
        <header style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h3 style={{ margin: 0 }}>Plano 2027</h3>
            <small className="muted">{d.antesDe2027 ? "O ano ainda não começou: as metas abaixo são as do Q1." : `Trimestre atual: Q${d.trimestre}.`} {d.fonte}</small>
          </div>
          <div role="group" aria-label="Cenário anual" style={{ display: "flex", gap: 6 }}>
            {["conservador", "realista", "ambicioso"].map((c) => <button key={c} type="button" className={cen === c ? "on" : ""} aria-pressed={cen === c} onClick={() => setCen(c)}>{c[0].toUpperCase() + c.slice(1)}</button>)}
          </div>
        </header>
        <div className="kpis" style={{ marginTop: 12 }}>
          {[["MRR em dezembro", fmt(a.mrr, "brl")], ["Faturamento do ano", fmt(a.faturamento, "brl")], ["Autônomos", a.autonomos], ["Clínicas", a.clinicas], ["Colaboradores", a.colaboradores], ["Programas Social", a.social]].map(([t, v]) => <div className="kpi" key={t}><span>{t}</span><b>{v}</b></div>)}
        </div>
        <small className="muted">O realista é a meta principal; o conservador é o mínimo e o ambicioso, a supermeta.</small>
      </section>

      <section className="panel" style={{ overflowX: "auto" }}>
        <h3>KPIs: meta do Q{d.trimestre} contra o realizado</h3>
        {pilares.map((p) => {
          const itens = d.kpis.filter((k) => k.pilar === p);
          if (!itens.length) return null;
          return (
            <div key={p} style={{ marginBottom: 12 }}>
              <h4 style={{ margin: "8px 0" }}>{PILAR[p]}</h4>
              <table className="tabela" style={{ width: "100%", minWidth: 560 }}>
                <thead><tr><th style={{ textAlign: "left" }}>Indicador</th><th style={{ textAlign: "right" }}>Meta Q{d.trimestre}</th><th style={{ textAlign: "right" }}>Atual</th><th style={{ minWidth: 100 }}>Avanço</th><th>Fonte</th></tr></thead>
                <tbody>
                  {itens.map((k) => (
                    <tr key={k.id} title={k.nota ?? ""}>
                      <td>{k.nome}{k.sentido === "max" ? " (máx.)" : ""}</td>
                      <td style={{ textAlign: "right" }}>{fmt(k.alvo, k.unidade)}</td>
                      <td style={{ textAlign: "right" }}>
                        {k.fonte === "Brain" ? fmt(k.atual, k.unidade) : (
                          <input aria-label={`Valor atual de ${k.nome}`} type="number" style={{ width: 90, textAlign: "right" }} defaultValue={k.atual ?? ""} onBlur={(e) => { const v = e.target.value; if (String(k.atual ?? "") !== v) salvar({ kpi: { id: k.id, valor: v === "" ? null : Number(v) } }, "Indicador atualizado"); }} />
                        )}
                      </td>
                      <td><Barra v={k.progresso} sentido={k.sentido} /></td>
                      <td>{k.fonte}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}
        <small className="muted">Indicadores manuais ficam como "sem dado" até você preencher. O Brain só mede o MRR por enquanto.</small>
      </section>

      <section className="panel">
        <h3>Como atingir: iniciativas do Q1 ({d.resumo.feitas} de {d.resumo.iniciativas} feitas)</h3>
        {pilares.map((p) => {
          const itens = d.iniciativas.filter((i) => i.pilar === p);
          if (!itens.length) return null;
          return (
            <div key={p} style={{ marginBottom: 12 }}>
              <h4 style={{ margin: "8px 0" }}>{PILAR[p]}</h4>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
                {itens.map((i) => (
                  <li key={i.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8, alignItems: "center" }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ textDecoration: i.status === "feito" ? "line-through" : "none" }}>{i.titulo}</div>
                      <small className="muted">{i.responsavel} · {i.prazo}</small>
                    </div>
                    <select aria-label={`Status: ${i.titulo}`} value={i.status} onChange={(e) => salvar({ iniciativa: { id: i.id, status: e.target.value, nota: i.nota } }, "Status atualizado")}>
                      {Object.entries(STATUS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      <section className="panel" style={{ overflowX: "auto" }}>
        <h3>Riscos do Q1 (proposta a validar com os sócios)</h3>
        <table className="tabela" style={{ width: "100%", minWidth: 640 }}>
          <thead><tr><th style={{ textAlign: "left" }}>Risco</th><th>Responsável</th><th style={{ textAlign: "left" }}>Sinal de alerta</th><th style={{ textAlign: "left" }}>Mitigação</th><th>Nível</th></tr></thead>
          <tbody>
            {d.riscos.map((r) => (
              <tr key={r.id}>
                <td>{r.risco}</td><td>{r.responsavel}</td><td>{r.sinal}</td><td>{r.mitigacao}</td>
                <td><select aria-label={`Nível: ${r.risco}`} value={r.nivel} onChange={(e) => salvar({ risco: { id: r.id, nivel: e.target.value } }, "Risco atualizado")}><option value="baixo">Baixo</option><option value="medio">Médio</option><option value="alto">Alto</option></select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
