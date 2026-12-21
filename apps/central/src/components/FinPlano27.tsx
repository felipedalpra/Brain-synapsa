// @ts-nocheck
// Planejamento 2027: cenários (conservador, realista, ambicioso), DRE e caixa projetados mês a mês, e os campos que ainda dependem de decisão.
import * as React from "react";
import { api } from "../api";
import { avisos } from "./Avisos";

const brl = (n) => (n < 0 ? `(${Math.abs(n).toLocaleString("pt-BR", { maximumFractionDigits: 0 })})` : n.toLocaleString("pt-BR", { maximumFractionDigits: 0 }));
const R = (n) => `R$ ${brl(n)}`;
const pct = (n) => `${(n * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const NOME = { conservador: "Conservador", realista: "Realista", ambicioso: "Ambicioso" };

export function FinPlano27() {
  const [d, setD] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [cen, setCen] = React.useState("realista");
  const [rascunho, setRascunho] = React.useState(null);
  const carregar = React.useCallback(() => {
    api.finPlano27().then((x) => { setD(x); setRascunho(null); setErro(null); }).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar."));
  }, []);
  React.useEffect(carregar, [carregar]);
  if (erro) return <p className="banner" role="alert">{erro}</p>;
  if (!d) return <p className="muted">Carregando o planejamento…</p>;
  const plano = rascunho ?? d.plano;
  const r = d.resultados[cen];
  const mudar = (fn) => { const p = JSON.parse(JSON.stringify(plano)); fn(p); setRascunho(p); };
  const salvar = async () => {
    try { const x = await api.finPlano27Salvar(rascunho); setD(x); setRascunho(null); avisos.push({ kind: "ok", title: "Planejamento salvo" }); }
    catch (e) { avisos.push({ kind: "erro", title: "Não deu certo", text: e instanceof Error ? e.message : "Erro", sticky: true }); }
  };
  const a = r.anual;
  const KPIs = [
    ["MRR em dezembro", R(a.mrrDezembro), `meta ${R(r.meta.mrrDezembro)} (${r.meta.difMrr >= 0 ? "+" : ""}${brl(r.meta.difMrr)})`],
    ["Faturamento do ano", R(a.receitaBruta), `meta ${R(r.meta.faturamentoAnual)}`],
    ["Margem bruta", pct(a.margemBruta), `EBITDA ${R(a.ebitda)}`],
    ["Caixa em dezembro", R(a.caixaDezembro), `menor caixa ${R(a.menorCaixa)} em ${a.mesMenorCaixa.slice(5)}/27`],
  ];
  return (
    <div className="dash-grid" style={{ display: "grid", gap: 16 }}>
      <section className="panel">
        <header style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>Planejamento 2027</h3>
          <div role="group" aria-label="Cenário" style={{ display: "flex", gap: 6 }}>
            {d.cenarios.map((c) => <button key={c} type="button" className={cen === c ? "on" : ""} aria-pressed={cen === c} onClick={() => setCen(c)}>{NOME[c]}</button>)}
          </div>
        </header>
        <div className="kpis" style={{ marginTop: 12 }}>
          {KPIs.map(([t, v, s]) => <div className="kpi" key={t}><span>{t}</span><b>{v}</b><small>{s}</small></div>)}
        </div>
      </section>

      {r.pendencias.length ? (
        <section className="panel" aria-label="Pendências">
          <h3>O que ainda precisa de decisão</h3>
          <ul>{r.pendencias.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </section>
      ) : null}

      <section className="panel" style={{ overflowX: "auto" }}>
        <h3>Por trimestre ({NOME[cen].toLowerCase()})</h3>
        <table className="tabela" style={{ width: "100%", minWidth: 520 }}>
          <thead><tr><th style={{ textAlign: "left" }}></th>{r.trimestres.map((t) => <th key={t.q} style={{ textAlign: "right" }}>T{t.q}</th>)}</tr></thead>
          <tbody>
            {[["MRR no fechamento", (t) => R(t.mrr)], ["Receita do trimestre", (t) => R(t.receitaBruta)], ["Psicólogos autônomos", (t) => t.autonomos], ["Clínicas", (t) => t.clinicas], ["Colaboradores (NR-1)", (t) => t.colaboradores]].map(([l, f]) => (
              <tr key={l}><td>{l}</td>{r.trimestres.map((t) => <td key={t.q} style={{ textAlign: "right" }}>{f(t)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel" style={{ overflowX: "auto" }}>
        <h3>Mês a mês</h3>
        <table className="tabela" style={{ width: "100%", minWidth: 900 }}>
          <thead><tr><th style={{ textAlign: "left" }}>R$</th>{r.meses.map((m) => <th key={m.mes} style={{ textAlign: "right" }}>{MES[Number(m.mes.slice(5)) - 1]}</th>)}</tr></thead>
          <tbody>
            {[["MRR", "mrr"], ["Receita bruta", "receitaBruta"], ["(−) Tributos", "tributos"], ["(−) Custos diretos", "custosDiretos"], ["Lucro bruto", "lucroBruto"], ["(−) Despesas", "despesasOperacionais"], ["(−) Pessoas", "pessoas"], ["EBITDA", "ebitda"], ["Caixa final", "caixaFinal"], ["Reserva mínima", "reservaMinima"]].map(([l, k]) => (
              <tr key={k} style={{ fontWeight: ["lucroBruto", "ebitda", "caixaFinal"].includes(k) ? 700 : 400 }}>
                <td>{l}</td>{r.meses.map((m) => <td key={m.mes} style={{ textAlign: "right", color: k === "caixaFinal" && m.caixaFinal < m.reservaMinima ? "var(--bad, #c0392b)" : undefined }}>{brl(m[k])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 12 }}>Caixa em vermelho está abaixo da reserva mínima do trimestre.</p>
      </section>

      <section className="panel">
        <h3>Premissas que você decide</h3>
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          <label>Tributos (% da receita)
            <input type="number" step="0.5" value={Math.round(plano.despesas.tributosPct * 1000) / 10} onChange={(e) => mudar((p) => { p.despesas.tributosPct = Number(e.target.value) / 100; })} />
          </label>
          <label>Ticket do autônomo (R$)
            <input type="number" value={plano.ticket.autonomo} onChange={(e) => mudar((p) => { p.ticket.autonomo = Number(e.target.value); })} />
          </label>
          <label>Ticket da clínica (R$)
            <input type="number" value={plano.ticket.clinica} onChange={(e) => mudar((p) => { p.ticket.clinica = Number(e.target.value); })} />
          </label>
          <label>Sócios com pró-labore
            <input type="number" value={plano.pessoas.socios} onChange={(e) => mudar((p) => { p.pessoas.socios = Number(e.target.value); })} />
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={plano.pessoas.proLaboreConfirmado} onChange={(e) => mudar((p) => { p.pessoas.proLaboreConfirmado = e.target.checked; })} />
            Pró-labore confirmado
          </label>
          <label>Aporte (R$)
            <input type="number" value={plano.caixa.aporte} onChange={(e) => mudar((p) => { p.caixa.aporte = Number(e.target.value); })} />
          </label>
          <label>Mês do aporte (1 a 12)
            <input type="number" min="1" max="12" value={plano.caixa.aporteMes} onChange={(e) => mudar((p) => { p.caixa.aporteMes = Number(e.target.value); })} />
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={plano.caixa.aporteConfirmado} onChange={(e) => mudar((p) => { p.caixa.aporteConfirmado = e.target.checked; })} />
            Aporte confirmado (entra no caixa)
          </label>
        </div>
        <h4 style={{ marginTop: 16 }}>Contratações</h4>
        <table className="tabela" style={{ width: "100%" }}>
          <thead><tr><th style={{ textAlign: "left" }}>Função</th><th>Mês de início (vazio = sem contratar)</th><th>Custo mensal (R$)</th></tr></thead>
          <tbody>
            {plano.pessoas.contratacoes.map((c, i) => (
              <tr key={i}>
                <td>{c.funcao}</td>
                <td><input type="number" min="1" max="12" value={c.inicio ?? ""} onChange={(e) => mudar((p) => { p.pessoas.contratacoes[i].inicio = e.target.value === "" ? null : Number(e.target.value); })} /></td>
                <td><input type="number" value={c.valor} onChange={(e) => mudar((p) => { p.pessoas.contratacoes[i].valor = Number(e.target.value); })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button type="button" disabled={!rascunho} onClick={salvar}>Salvar planejamento</button>
          <button type="button" disabled={!rascunho} onClick={() => setRascunho(null)}>Descartar</button>
        </div>
        {rascunho ? <p className="muted" style={{ fontSize: 12 }}>As tabelas acima ainda mostram o plano salvo. Salve para recalcular.</p> : null}
      </section>
    </div>
  );
}
