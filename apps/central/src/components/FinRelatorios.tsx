// @ts-nocheck
// Espaço dos relatórios financeiros: cada versão guardada, com data, gerada à mão ou sozinha. Abre, baixa em CSV e exporta em PDF.
import * as React from "react";
import { api } from "../api";
import { avisos } from "./Avisos";

const num = (n) => (n < 0 ? `(${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const cel = (l, v) => (l.tipo === "pct" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : l.tipo === "grupo" ? "" : num(v));
const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const q = (c) => `"${String(c).replace(/"/g, '""')}"`;
const quando = (ms) => new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const rot = (m) => `${m.rotulo}${m.status === "provisorio" ? " (provisório)" : ""}`;

function csv(r) {
  const cab = [r.titulo, ...r.meses.map(rot), "Total"];
  const lin = r.linhas.map((l) => [l.label, ...l.valores.map((v) => (l.tipo === "grupo" ? "" : l.tipo === "pct" ? `${v.toLocaleString("pt-BR")}%` : v.toFixed(2).replace(".", ","))), l.total === undefined || l.tipo === "pct" || l.tipo === "grupo" ? "" : l.total.toFixed(2).replace(".", ",")]);
  return "﻿" + [cab, ...lin, [], ...r.notas.map((n) => [n])].map((l) => l.map(q).join(";")).join("\r\n");
}
function baixar(nome, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function imprimir(r) {
  const w = window.open("", "_blank");
  if (!w) { avisos.push({ kind: "erro", title: "O navegador bloqueou a janela. Permita pop-ups para este site e tente de novo." }); return; }
  const tem = r.linhas.some((l) => l.total !== undefined);
  const cab = r.meses.map((m) => `<th>${esc(m.rotulo)}${m.status === "provisorio" ? "<br><small>provisório</small>" : ""}</th>`).join("");
  const corpo = r.linhas.map((l) => `<tr class="${l.tipo}"><td>${esc(l.label)}</td>${l.valores.map((v) => `<td>${cel(l, v)}</td>`).join("")}${tem ? `<td>${l.total === undefined || l.tipo === "pct" || l.tipo === "grupo" ? "" : num(l.total)}</td>` : ""}</tr>`).join("");
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(r.titulo)}</title><style>
    @page{size:A4 landscape;margin:12mm} body{font:11px/1.35 system-ui,sans-serif;color:#111;margin:0} h1{font-size:16px;margin:0 0 2px} p{margin:2px 0 10px;color:#444}
    table{border-collapse:collapse;width:100%} th,td{padding:3px 6px;text-align:right;border-bottom:1px solid #ddd} th:first-child,td:first-child{text-align:left}
    thead th{border-bottom:2px solid #111} tr.total td{font-weight:700;border-top:1px solid #111} tr.grupo td{font-weight:700;padding-top:10px;border-bottom:none} tr.sub td{color:#555;font-size:10px} tr.sub td:first-child{padding-left:22px} tr.pct td{font-style:italic;color:#444}
    small{font-weight:400;color:#a60} ul{margin:10px 0 0;padding-left:16px;color:#444;font-size:10px}</style></head><body>
    <h1>${esc(r.titulo)}</h1><p>Synapsa Tecnologia LTDA · CNPJ 66.976.284/0001-64 · Simples Nacional · valores em R$, por competência · gerado em ${esc(quando(r.geradoEm))}</p>
    <table><thead><tr><th></th>${cab}${tem ? "<th>Total</th>" : ""}</tr></thead><tbody>${corpo}</tbody></table><ul>${r.notas.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
    <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
  w.document.close();
}

function Visualizar({ r }) {
  const tem = r.linhas.some((l) => l.total !== undefined);
  return (
    <section className="panel" style={{ overflowX: "auto" }}>
      <table className="tabela" style={{ width: "100%", minWidth: 640 }}>
        <thead><tr><th style={{ textAlign: "left" }}>R$</th>{r.meses.map((m) => <th key={m.mes} style={{ textAlign: "right" }}>{m.rotulo}{m.status === "provisorio" ? <><br /><small style={{ color: "var(--warn)" }}>provisório</small></> : null}</th>)}{tem ? <th style={{ textAlign: "right" }}>Total</th> : null}</tr></thead>
        <tbody>
          {r.linhas.map((l, i) => (
            <tr key={i} style={{ fontWeight: l.tipo === "total" || l.tipo === "grupo" ? 700 : 400, opacity: l.tipo === "sub" ? 0.7 : 1, fontStyle: l.tipo === "pct" ? "italic" : "normal", borderTop: l.tipo === "total" ? "1px solid var(--line, #444)" : undefined }}>
              <td style={{ paddingLeft: l.tipo === "sub" ? 24 : undefined }}>{l.label}</td>
              {l.valores.map((v, k) => <td key={k} style={{ textAlign: "right" }}>{cel(l, v)}</td>)}
              {tem ? <td style={{ textAlign: "right" }}>{l.total === undefined || l.tipo === "pct" || l.tipo === "grupo" ? "" : num(l.total)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="muted" style={{ fontSize: 12 }}>{r.notas.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </section>
  );
}

export function FinRelatorios() {
  const [d, setD] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [aberto, setAberto] = React.useState(null);
  const [ocupado, setOcupado] = React.useState(false);
  React.useEffect(() => { api.finRelatorios().then(setD).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")); }, []);
  const abrir = async (id) => {
    try { setAberto(await api.finRelatorio(id)); } catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui abrir." }); }
  };
  const gerar = async () => {
    setOcupado(true);
    try { setD(await api.finRelatoriosGerar()); avisos.push({ kind: "ok", title: "Relatórios gerados com os dados de agora." }); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui gerar." }); }
    finally { setOcupado(false); }
  };
  const auto = async () => {
    try { setD(await api.finRelatoriosAuto(!d.auto)); } catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui mudar." }); }
  };
  if (erro) return <p className="empty">{erro}</p>;
  if (!d) return <p className="empty">Carregando…</p>;
  const vazio = d.tipos.every((t) => !t.versoes.length);
  return (
    <div className="stack">
      <section className="panel">
        <div className="seo-head">
          <h2>Relatórios</h2>
          <div className="ig-acoes">
            <button type="button" className="btn" onClick={auto} aria-pressed={d.auto}>{d.auto ? "Geração automática: ligada" : "Geração automática: desligada"}</button>
            <button type="button" className="btn btn-go" disabled={ocupado} onClick={gerar}>Gerar agora</button>
          </div>
        </div>
        <p className="muted">{d.auto ? "O Brain guarda uma versão nova de cada relatório todo dia de manhã e sempre que você lança o PGDAS-D, importa o extrato ou muda as premissas, só se os números mudaram." : "A geração automática está desligada. Os relatórios só são guardados quando você clica em Gerar agora."}</p>
      </section>
      {vazio ? <p className="empty">Nenhum relatório ainda. Lance o PGDAS-D de um mês na aba "DRE contábil" e eles aparecem aqui.</p> : null}
      {d.tipos.filter((t) => t.versoes.length).map((t) => (
        <section className="panel" key={t.tipo}>
          <h3>{t.titulo}</h3>
          <p className="muted">Última versão: {quando(t.versoes[0].geradoEm)}, até {t.versoes[0].ref}{t.versoes[0].gatilho === "automatico" ? ", gerada sozinha" : ", gerada por você"}. {t.versoes.length} {t.versoes.length === 1 ? "versão guardada" : "versões guardadas"}.</p>
          <div className="ig-acoes" style={{ flexWrap: "wrap" }}>
            <button type="button" className="btn btn-go" onClick={() => abrir(t.versoes[0].id)}>Abrir a última</button>
            {t.versoes.slice(1, 6).map((v) => <button type="button" className="btn" key={v.id} onClick={() => abrir(v.id)}>{quando(v.geradoEm)}</button>)}
          </div>
        </section>
      ))}
      {aberto ? (
        <>
          <section className="panel">
            <div className="seo-head">
              <h3>{aberto.titulo}, versão de {quando(aberto.geradoEm)}</h3>
              <div className="ig-acoes">
                <button type="button" className="btn" onClick={() => baixar(`${aberto.tipo}-synapsa-${new Date(aberto.geradoEm).toISOString().slice(0, 10)}.csv`, csv(aberto))}>Baixar para Excel (CSV)</button>
                <button type="button" className="btn btn-go" onClick={() => imprimir(aberto)}>Exportar PDF</button>
                <button type="button" className="btn" onClick={() => setAberto(null)}>Fechar</button>
              </div>
            </div>
          </section>
          <Visualizar r={aberto} />
        </>
      ) : null}
    </div>
  );
}
