// @ts-nocheck
// Balanço patrimonial e balancete por mês, no mesmo regime da DRE contábil. Exporta CSV (Excel) e PDF (impressão do navegador).
import * as React from "react";
import { api } from "../api";
import { avisos } from "./Avisos";

const num = (n) => (n < 0 ? `(${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const dc = (n) => (n === 0 ? "0,00" : `${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${n > 0 ? "D" : "C"}`);
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const q = (c) => `"${String(c).replace(/"/g, '""')}"`;
const vir = (n) => n.toFixed(2).replace(".", ",");

function csvBalanco(r) {
  const cab = ["Balanço patrimonial", ...r.meses.map((m) => `${m.rotulo}${m.status === "provisorio" ? " (provisório)" : ""}`)];
  const lin = r.balanco.map((l) => [l.label, ...l.valores.map((v) => (l.tipo === "grupo" ? "" : vir(v)))]);
  return "﻿" + [cab, ...lin, [], ...r.notas.map((n) => [n])].map((l) => l.map(q).join(";")).join("\r\n");
}
function csvBalancete(r, i) {
  const cab = [`Balancete ${r.meses[i].rotulo}`, "Conta", "Saldo anterior", "Débitos", "Créditos", "Saldo final"];
  const lin = r.balancete.map((c) => { const x = c.meses[i]; return [c.codigo, c.nome, vir(x.anterior), vir(x.debito), vir(x.credito), vir(x.final)]; });
  return "﻿" + [cab, ...lin, [], ...r.notas.map((n) => [n])].map((l) => l.map(q).join(";")).join("\r\n");
}
function baixar(nome, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function imprimir(titulo, thead, tbody, notas) {
  const w = window.open("", "_blank");
  if (!w) { avisos.push({ kind: "erro", title: "O navegador bloqueou a janela. Permita pop-ups para este site e tente de novo." }); return; }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>
    @page{size:A4 landscape;margin:12mm} body{font:11px/1.35 system-ui,sans-serif;color:#111;margin:0} h1{font-size:16px;margin:0 0 2px} p{margin:2px 0 10px;color:#444}
    table{border-collapse:collapse;width:100%} th,td{padding:3px 6px;text-align:right;border-bottom:1px solid #ddd} th:first-child,td:first-child{text-align:left}
    thead th{border-bottom:2px solid #111} tr.total td{font-weight:700;border-top:1px solid #111} tr.grupo td{font-weight:700;padding-top:10px;border-bottom:none} small{font-weight:400;color:#a60}
    ul{margin:10px 0 0;padding-left:16px;color:#444;font-size:10px}</style></head><body>
    <h1>${esc(titulo)}</h1><p>Synapsa Tecnologia LTDA · CNPJ 66.976.284/0001-64 · Simples Nacional · valores em R$, por competência</p>
    <table><thead>${thead}</thead><tbody>${tbody}</tbody></table><ul>${notas.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
    <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
  w.document.close();
}

function ConfigBalanco({ r, onSalvo }) {
  const [aberto, setAberto] = React.useState(false);
  const [f, setF] = React.useState({ saldoInicial: String(r.config.saldoInicial), capitalSocial: String(r.config.capitalSocial), capitalIntegralizado: String(r.config.capitalIntegralizado) });
  const [ocupado, setOcupado] = React.useState(false);
  const campo = (k, rot) => <label className="muted" style={{ display: "grid", gap: 2, fontSize: 12 }}>{rot}<input type="text" inputMode="decimal" className="seo-busca" style={{ width: 130 }} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(",", ".") })} aria-label={rot} /></label>;
  const salvar = async () => {
    setOcupado(true);
    try { onSalvo(await api.finBalancoConfig(f)); avisos.push({ kind: "ok", title: "Premissas do balanço salvas." }); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui salvar." }); }
    finally { setOcupado(false); }
  };
  return (
    <section className="panel">
      <div className="seo-head"><h3>Premissas do balanço</h3><button type="button" className="btn" onClick={() => setAberto(!aberto)}>{aberto ? "Fechar" : "Editar"}</button></div>
      <p className="muted">Capital social {num(r.config.capitalSocial)}, integralizado {num(r.config.capitalIntegralizado)}. Saldo inicial do Inter antes do primeiro lançamento do extrato: {num(r.config.saldoInicial)}.</p>
      {aberto ? (
        <div className="ig-acoes" style={{ flexWrap: "wrap", alignItems: "end" }}>
          {campo("saldoInicial", "Saldo inicial do Inter")}{campo("capitalSocial", "Capital social")}{campo("capitalIntegralizado", "Capital integralizado")}
          <button type="button" className="btn btn-go" disabled={ocupado} onClick={salvar}>Salvar</button>
        </div>
      ) : null}
    </section>
  );
}

export function FinBalanco() {
  const [r, setR] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [vista, setVista] = React.useState("balanco");
  const [mes, setMes] = React.useState(null);
  React.useEffect(() => { api.finBalanco().then(setR).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")); }, []);
  if (erro) return <p className="empty">{erro}</p>;
  if (!r) return <p className="empty">Carregando…</p>;
  if (r.vazio) return <p className="empty">{r.aviso}</p>;
  const i = mes === null ? r.meses.length - 1 : mes;
  const cabBal = `<tr><th></th>${r.meses.map((m) => `<th>${esc(m.rotulo)}${m.status === "provisorio" ? "<br><small>provisório</small>" : ""}</th>`).join("")}</tr>`;
  const corpoBal = r.balanco.map((l) => `<tr class="${l.tipo}"><td>${esc(l.label)}</td>${l.valores.map((v) => `<td>${l.tipo === "grupo" ? "" : num(v)}</td>`).join("")}</tr>`).join("");
  const cabBct = "<tr><th>Conta</th><th></th><th>Saldo anterior</th><th>Débitos</th><th>Créditos</th><th>Saldo final</th></tr>";
  const corpoBct = r.balancete.map((c) => { const x = c.meses[i]; return `<tr><td>${esc(c.codigo)}</td><td style="text-align:left">${esc(c.nome)}</td><td>${dc(x.anterior)}</td><td>${num(x.debito)}</td><td>${num(x.credito)}</td><td>${dc(x.final)}</td></tr>`; }).join("");
  return (
    <div className="stack">
      <section className="panel">
        <div className="seo-head">
          <h2>Balanço e balancete</h2>
          <div className="ig-acoes">
            <button type="button" className="btn" onClick={() => (vista === "balanco" ? baixar("Balanco-Synapsa.csv", csvBalanco(r)) : baixar(`Balancete-Synapsa-${r.meses[i].mes}.csv`, csvBalancete(r, i)))}>Baixar para Excel (CSV)</button>
            <button type="button" className="btn btn-go" onClick={() => (vista === "balanco" ? imprimir("Balanço patrimonial", cabBal, corpoBal, r.notas) : imprimir(`Balancete de verificação, ${r.meses[i].rotulo}`, cabBct, corpoBct, r.notas))}>Exportar PDF</button>
          </div>
        </div>
        <div className="ig-acoes" role="tablist" aria-label="Demonstração">
          <button type="button" role="tab" aria-selected={vista === "balanco"} className={`btn ${vista === "balanco" ? "btn-go" : ""}`} onClick={() => setVista("balanco")}>Balanço</button>
          <button type="button" role="tab" aria-selected={vista === "balancete"} className={`btn ${vista === "balancete" ? "btn-go" : ""}`} onClick={() => setVista("balancete")}>Balancete</button>
          {vista === "balancete" ? (
            <select className="seo-busca" value={i} onChange={(e) => setMes(Number(e.target.value))} aria-label="Mês do balancete">
              {r.meses.map((m, k) => <option key={m.mes} value={k}>{m.rotulo}{m.status === "provisorio" ? " (provisório)" : ""}</option>)}
            </select>
          ) : null}
        </div>
        <p className="muted">{r.fecha.every(Boolean) ? "Ativo = passivo + patrimônio líquido em todos os meses." : "Atenção: o balanço não fecha em algum mês."}</p>
      </section>
      <section className="panel" style={{ overflowX: "auto" }}>
        {vista === "balanco" ? (
          <table className="tabela" style={{ width: "100%", minWidth: 640 }}>
            <thead><tr><th style={{ textAlign: "left" }}>R$</th>{r.meses.map((m) => <th key={m.mes} style={{ textAlign: "right" }}>{m.rotulo}{m.status === "provisorio" ? <><br /><small style={{ color: "var(--warn)" }}>provisório</small></> : null}</th>)}</tr></thead>
            <tbody>
              {r.balanco.map((l, k) => (
                <tr key={k} style={{ fontWeight: l.tipo === "item" ? 400 : 700, borderTop: l.tipo === "total" ? "1px solid var(--line, #444)" : undefined }}>
                  <td>{l.label}</td>
                  {l.valores.map((v, j) => <td key={j} style={{ textAlign: "right" }}>{l.tipo === "grupo" ? "" : num(v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="tabela" style={{ width: "100%", minWidth: 640 }}>
            <thead><tr><th style={{ textAlign: "left" }}>Código</th><th style={{ textAlign: "left" }}>Conta</th><th style={{ textAlign: "right" }}>Saldo anterior</th><th style={{ textAlign: "right" }}>Débitos</th><th style={{ textAlign: "right" }}>Créditos</th><th style={{ textAlign: "right" }}>Saldo final</th></tr></thead>
            <tbody>
              {r.balancete.map((c) => { const x = c.meses[i]; return (
                <tr key={c.codigo}><td>{c.codigo}</td><td>{c.nome}</td><td style={{ textAlign: "right" }}>{dc(x.anterior)}</td><td style={{ textAlign: "right" }}>{num(x.debito)}</td><td style={{ textAlign: "right" }}>{num(x.credito)}</td><td style={{ textAlign: "right" }}>{dc(x.final)}</td></tr>
              ); })}
            </tbody>
          </table>
        )}
      </section>
      <ConfigBalanco r={r} onSalvo={setR} />
      <ul className="muted" style={{ fontSize: 12 }}>{r.notas.map((n, k) => <li key={k}>{n}</li>)}</ul>
    </div>
  );
}
