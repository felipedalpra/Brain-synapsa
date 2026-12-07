// @ts-nocheck
// Margem de contribuição e resultado por modo (autônomo × clínica). Visão gerencial; a configuração define quem é clínica e quais custos são diretos.
import * as React from "react";
import { api } from "../api";
import { avisos } from "./Avisos";

const num = (n) => (n < 0 ? `(${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const cel = (l, v) => (l.tipo === "pct" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : num(v));
const q = (c) => `"${String(c).replace(/"/g, '""')}"`;
const vir = (n, l) => (l.tipo === "pct" ? `${String(n).replace(".", ",")}%` : n.toFixed(2).replace(".", ","));

function csv(r) {
  const cab = ["Margem por modo", ...r.meses.map((m) => m.rotulo), "Total"];
  const bloco = (nome, linhas) => [[nome], ...linhas.map((l) => [l.label, ...l.valores.map((v) => vir(v, l)), l.tipo === "pct" ? "" : vir(l.total, l)])];
  const out = [cab, ...r.modos.flatMap((m) => bloco(m.nome, m.linhas)), ...bloco("Total da empresa", r.total), [], ...r.notas.map((n) => [n])];
  return "﻿" + out.map((l) => l.map(q).join(";")).join("\r\n");
}
function baixar(nome, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Tabela({ titulo, meses, linhas }) {
  return (
    <section className="panel" style={{ overflowX: "auto" }}>
      <h3>{titulo}</h3>
      <table className="tabela" style={{ width: "100%", minWidth: 640 }}>
        <thead><tr><th style={{ textAlign: "left" }}>R$</th>{meses.map((m) => <th key={m.mes} style={{ textAlign: "right" }}>{m.rotulo}{m.status === "provisorio" ? <><br /><small style={{ color: "var(--warn)" }}>provisório</small></> : null}</th>)}<th style={{ textAlign: "right" }}>Total</th></tr></thead>
        <tbody>
          {linhas.map((l, k) => (
            <tr key={k} style={{ fontWeight: l.tipo === "total" ? 700 : 400, opacity: l.tipo === "sub" ? 0.7 : 1, fontStyle: l.tipo === "pct" ? "italic" : "normal", borderTop: l.tipo === "total" ? "1px solid var(--line, #444)" : undefined }}>
              <td style={{ paddingLeft: l.tipo === "sub" ? 24 : undefined }}>{l.label}</td>
              {l.valores.map((v, j) => <td key={j} style={{ textAlign: "right" }}>{cel(l, v)}</td>)}
              <td style={{ textAlign: "right" }}>{cel(l, l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Config({ r, onSalvo }) {
  const [aberto, setAberto] = React.useState(false);
  const [clin, setClin] = React.useState(r.config.clinicas.join(", "));
  const [reg, setReg] = React.useState(r.config.custos.map((x) => `${x.padrao} = ${x.modo}`).join("\n"));
  const [ocupado, setOcupado] = React.useState(false);
  const salvar = async () => {
    setOcupado(true);
    try {
      const clinicas = clin.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
      const custos = reg.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [p, m] = l.split("="); return { padrao: (p ?? "").trim(), modo: (m ?? "").trim().toLowerCase().startsWith("cl") ? "clinica" : "autonomo" }; });
      onSalvo(await api.finModoConfig({ clinicas, custos }));
      avisos.push({ kind: "ok", title: "Configuração de modos salva." });
    } catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui salvar." }); }
    finally { setOcupado(false); }
  };
  return (
    <section className="panel">
      <div className="seo-head"><h3>Quem é clínica e custos diretos</h3><button type="button" className="btn" onClick={() => setAberto(!aberto)}>{aberto ? "Fechar" : "Editar"}</button></div>
      <p className="muted">Clínicas: {r.config.clinicas.length ? r.config.clinicas.join(", ") : "nenhuma cadastrada (tudo conta como autônomo)"}. Regras de custo direto: {r.config.custos.length || "nenhuma"}.</p>
      {aberto ? (
        <div className="stack">
          <label className="muted" style={{ display: "grid", gap: 2, fontSize: 12 }}>Nomes de clientes que são clínicas (separe por vírgula; vale um trecho do nome)
            <input type="text" className="seo-busca" value={clin} onChange={(e) => setClin(e.target.value)} aria-label="Clínicas" />
          </label>
          <label className="muted" style={{ display: "grid", gap: 2, fontSize: 12 }}>Custos diretos: uma regra por linha, "trecho da descrição = autonomo" ou "= clinica"
            <textarea className="seo-busca" rows={4} value={reg} onChange={(e) => setReg(e.target.value)} aria-label="Regras de custo direto" />
          </label>
          <div className="ig-acoes"><button type="button" className="btn btn-go" disabled={ocupado} onClick={salvar}>Salvar</button></div>
        </div>
      ) : null}
    </section>
  );
}

export function FinMargem() {
  const [r, setR] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  React.useEffect(() => { api.finMargemModo().then(setR).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")); }, []);
  if (erro) return <p className="empty">{erro}</p>;
  if (!r) return <p className="empty">Carregando…</p>;
  if (r.vazio) return <p className="empty">{r.aviso}</p>;
  return (
    <div className="stack">
      <section className="panel">
        <div className="seo-head">
          <h2>Margem por modo</h2>
          <div className="ig-acoes"><button type="button" className="btn" onClick={() => baixar("Margem-por-modo-Synapsa.csv", csv(r))}>Baixar para Excel (CSV)</button></div>
        </div>
        <div className="ig-acoes" style={{ flexWrap: "wrap", gap: 24 }}>
          {r.modos.map((m) => (
            <div key={m.modo}><div className="muted" style={{ fontSize: 12 }}>{m.nome} hoje</div><strong>R$ {num(r.mrr[m.modo].mrr)}/mês</strong> <span className="muted">· {r.mrr[m.modo].clientes} cliente(s)</span></div>
          ))}
        </div>
      </section>
      {r.modos.map((m) => <Tabela key={m.modo} titulo={m.nome} meses={r.meses} linhas={m.linhas} />)}
      <Tabela titulo="Total da empresa" meses={r.meses} linhas={r.total} />
      <section className="panel" style={{ overflowX: "auto" }}>
        <h3>Como cada custo foi atribuído</h3>
        <table className="tabela" style={{ width: "100%", minWidth: 480 }}>
          <thead><tr><th style={{ textAlign: "left" }}>Custo</th><th style={{ textAlign: "left" }}>Categoria</th><th style={{ textAlign: "left" }}>Atribuição</th><th style={{ textAlign: "right" }}>Total R$</th></tr></thead>
          <tbody>{r.custos.map((c, k) => <tr key={k}><td>{c.desc}</td><td>{c.cat}</td><td>{c.modo === "autonomo" ? "Direto: autônomo" : c.modo === "clinica" ? "Direto: clínica" : "Compartilhado (rateio)"}</td><td style={{ textAlign: "right" }}>{num(c.total)}</td></tr>)}</tbody>
        </table>
      </section>
      <Config r={r} onSalvo={setR} />
      <ul className="muted" style={{ fontSize: 12 }}>{r.notas.map((n, k) => <li key={k}>{n}</li>)}</ul>
    </div>
  );
}
