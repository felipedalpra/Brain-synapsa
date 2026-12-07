// @ts-nocheck
// DRE contábil (CPC 26) para investidores: receita bruta declarada no PGDAS-D, DAS como dedução, por competência.
// Exporta em CSV (abre no Excel) e em PDF (pela impressão do navegador).
import * as React from "react";
import { api } from "../api";
import { avisos } from "./Avisos";

const num = (n) => (n < 0 ? `(${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const cel = (l, v) => (l.tipo === "pct" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : num(v));
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

function csv(r) {
  const cab = ["Demonstração do Resultado (por competência)", ...r.meses.map((m) => `${m.rotulo}${m.status === "provisorio" ? " (provisório)" : ""}`), "Total"];
  const lin = r.linhas.map((l) => [l.label, ...l.valores.map((v) => (l.tipo === "pct" ? `${v.toLocaleString("pt-BR")}%` : v.toFixed(2).replace(".", ","))), l.tipo === "pct" ? `${l.total.toLocaleString("pt-BR")}%` : l.total.toFixed(2).replace(".", ",")]);
  const notas = r.notas.map((n) => [n]);
  const q = (c) => `"${String(c).replace(/"/g, '""')}"`;
  return "﻿" + [cab, ...lin, [], ["Conciliação: receita no Brain", ...r.conciliacao.brain.map((v) => v.toFixed(2).replace(".", ","))], ["Receita declarada (PGDAS-D)", ...r.conciliacao.declarada.map((v) => (v === null ? "" : v.toFixed(2).replace(".", ",")))], [], ...notas].map((l) => l.map(q).join(";")).join("\r\n");
}

function baixar(nome, texto, tipo) {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function imprimir(r) {
  const w = window.open("", "_blank");
  if (!w) { avisos.push({ kind: "erro", title: "O navegador bloqueou a janela. Permita pop-ups para este site e tente de novo." }); return; }
  const cab = r.meses.map((m) => `<th>${esc(m.rotulo)}${m.status === "provisorio" ? "<br><small>provisório</small>" : ""}</th>`).join("");
  const corpo = r.linhas.map((l) => `<tr class="${l.tipo}"><td>${esc(l.label)}</td>${l.valores.map((v) => `<td>${cel(l, v)}</td>`).join("")}<td>${cel(l, l.total)}</td></tr>`).join("");
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>DRE Synapsa Tecnologia LTDA</title><style>
    @page{size:A4 landscape;margin:12mm} body{font:11px/1.35 system-ui,sans-serif;color:#111;margin:0} h1{font-size:16px;margin:0 0 2px} p{margin:2px 0 10px;color:#444}
    table{border-collapse:collapse;width:100%} th,td{padding:3px 6px;text-align:right;border-bottom:1px solid #ddd} th:first-child,td:first-child{text-align:left}
    thead th{border-bottom:2px solid #111} tr.total td{font-weight:700;border-top:1px solid #111} tr.sub td{color:#555;font-size:10px;padding-left:6px} tr.sub td:first-child{padding-left:22px} tr.pct td{font-style:italic;color:#444}
    small{font-weight:400;color:#a60} ul{margin:10px 0 0;padding-left:16px;color:#444;font-size:10px}</style></head><body>
    <h1>Demonstração do Resultado do Exercício</h1><p>Synapsa Tecnologia LTDA · CNPJ 66.976.284/0001-64 · Simples Nacional · valores em R$, por competência</p>
    <table><thead><tr><th>${""}</th>${cab}<th>Total</th></tr></thead><tbody>${corpo}</tbody></table>
    <ul>${r.notas.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
  w.document.close();
}

function FormFiscal({ r, onSalvo }) {
  const [aberto, setAberto] = React.useState(false);
  const [f, setF] = React.useState({ mes: "", receita: "", irpj: "", csll: "", cofins: "", pis: "", cpp: "", iss: "", juros: "", receitaStripe: "" });
  const [ocupado, setOcupado] = React.useState(false);
  const campo = (k, rot, w = 90) => <label className="muted" style={{ display: "grid", gap: 2, fontSize: 12 }}>{rot}<input type="text" inputMode="decimal" className="seo-busca" style={{ width: w }} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(",", ".") })} aria-label={rot} /></label>;
  const salvar = async () => {
    setOcupado(true);
    try {
      const out = await api.finFiscal(f);
      avisos.push({ kind: "ok", title: `Dados fiscais de ${f.mes} salvos.` });
      setF({ mes: "", receita: "", irpj: "", csll: "", cofins: "", pis: "", cpp: "", iss: "", juros: "", receitaStripe: "" });
      onSalvo(out);
    } catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui salvar." }); }
    finally { setOcupado(false); }
  };
  return (
    <section className="panel">
      <div className="seo-head"><h3>Dados do PGDAS-D</h3><button type="button" className="btn" onClick={() => setAberto(!aberto)}>{aberto ? "Fechar" : "Lançar ou corrigir um mês"}</button></div>
      <p className="muted">Receita bruta e DAS de cada mês, como na declaração do Simples. Mês declarado vira "oficial" no DRE.</p>
      {aberto ? (
        <>
          <div className="ig-acoes" style={{ flexWrap: "wrap", alignItems: "end" }}>
            {campo("mes", "Mês (AAAA-MM)", 100)}{campo("receita", "Receita bruta")}{campo("irpj", "IRPJ", 70)}{campo("csll", "CSLL", 70)}{campo("cofins", "COFINS", 70)}{campo("pis", "PIS", 70)}{campo("cpp", "INSS/CPP", 70)}{campo("iss", "ISS", 70)}{campo("juros", "Juros/multa", 80)}{campo("receitaStripe", "Vendas do Stripe incluídas", 120)}
            <button type="button" className="btn btn-go" disabled={ocupado || !f.mes || f.receita === ""} onClick={salvar}>Salvar mês</button>
          </div>
        </>
      ) : null}
    </section>
  );
}

export function FinDreOficial() {
  const [r, setR] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  React.useEffect(() => { api.finDreOficial().then(setR).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")); }, []);
  if (erro) return <p className="empty">{erro}</p>;
  if (!r) return <p className="empty">Carregando…</p>;
  return (
    <div className="stack">
      <section className="panel">
        <div className="seo-head">
          <h2>DRE contábil</h2>
          {!r.vazio ? (
            <div className="ig-acoes">
              <button type="button" className="btn" onClick={() => baixar("DRE-Synapsa.csv", csv(r), "text/csv;charset=utf-8")}>Baixar para Excel (CSV)</button>
              <button type="button" className="btn btn-go" onClick={() => imprimir(r)}>Exportar PDF</button>
            </div>
          ) : null}
        </div>
        <p className="muted">Por competência, no padrão do CPC 26, com a receita declarada no Simples. Meses sem declaração aparecem como provisórios.</p>
      </section>
      {r.vazio ? <p className="empty">{r.aviso}</p> : (
        <section className="panel" style={{ overflowX: "auto" }}>
          <table className="tabela" style={{ width: "100%", minWidth: 640 }}>
            <thead><tr><th style={{ textAlign: "left" }}>R$</th>{r.meses.map((m) => <th key={m.mes} style={{ textAlign: "right" }}>{m.rotulo}{m.status === "provisorio" ? <><br /><small style={{ color: "var(--warn)" }}>provisório</small></> : null}</th>)}<th style={{ textAlign: "right" }}>Total</th></tr></thead>
            <tbody>
              {r.linhas.map((l, i) => (
                <tr key={i} style={{ fontWeight: l.tipo === "total" ? 700 : 400, opacity: l.tipo === "sub" ? 0.7 : 1, fontStyle: l.tipo === "pct" ? "italic" : "normal", borderTop: l.tipo === "total" ? "1px solid var(--line, #444)" : undefined }}>
                  <td style={{ paddingLeft: l.tipo === "sub" ? 24 : undefined }}>{l.label}</td>
                  {l.valores.map((v, k) => <td key={k} style={{ textAlign: "right" }}>{cel(l, v)}</td>)}
                  <td style={{ textAlign: "right" }}>{cel(l, l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {!r.vazio ? (
        <section className="panel" style={{ overflowX: "auto" }}>
          <h3>Conciliação: receita no Brain × declarada</h3>
          <p className="muted">Diferença = o que o Brain registra a mais ou a menos que o Simples. Pode ser prazo (faturou num mês e recebeu no outro) ou lançamento a revisar.</p>
          <table className="tabela" style={{ width: "100%", minWidth: 640 }}>
            <thead><tr><th style={{ textAlign: "left" }}>R$</th>{r.meses.map((m) => <th key={m.mes} style={{ textAlign: "right" }}>{m.rotulo}</th>)}</tr></thead>
            <tbody>
              <tr><td>Receita no Brain</td>{r.conciliacao.brain.map((v, i) => <td key={i} style={{ textAlign: "right" }}>{num(v)}</td>)}</tr>
              <tr><td>Declarada (PGDAS-D)</td>{r.conciliacao.declarada.map((v, i) => <td key={i} style={{ textAlign: "right" }}>{v === null ? "—" : num(v)}</td>)}</tr>
              <tr style={{ fontWeight: 700 }}><td>Diferença</td>{r.conciliacao.diferenca.map((v, i) => <td key={i} style={{ textAlign: "right" }}>{v === null ? "—" : num(v)}</td>)}</tr>
            </tbody>
          </table>
        </section>
      ) : null}
      <FormFiscal r={r} onSalvo={setR} />
      {!r.vazio ? <ul className="muted" style={{ fontSize: 12 }}>{r.notas.map((n, i) => <li key={i}>{n}</li>)}</ul> : null}
    </div>
  );
}
