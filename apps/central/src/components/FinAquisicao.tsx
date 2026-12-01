// @ts-nocheck
// Aquisição e unit economics: campanhas e eventos com o gasto, os clientes que trouxeram, e CAC, ROI, LTV, payback, burn e runway.
import * as React from "react";
import { _ } from "../lib";
import { api } from "../api";
import { avisos } from "./Avisos";

const dmy = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const pct = (v) => (v === null || v === undefined ? "—" : `${v.toLocaleString("pt-BR")}%`);
const mes = (v) => (v === null || v === undefined ? "—" : `${v.toLocaleString("pt-BR")} ${v === 1 ? "mês" : "meses"}`);
const brl = (v) => (v === null || v === undefined ? "—" : _(v));
const num = (s) => { const t = String(s ?? "").trim(); if (!t) return NaN; return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); };

function Kpi({ r, v, s, cls = "" }) {
  return <div className="kpi"><span>{r}</span><b className={cls}>{v}</b>{s ? <small>{s}</small> : null}</div>;
}

function CampanhaForm({ canais, hoje, inicial, aoFeito, aoCancelar }) {
  const [f, setF] = React.useState(inicial ?? { nome: "", canal: canais[0], data: hoje, gasto: "", obs: "" });
  const [busy, setBusy] = React.useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const enviar = async (ev) => {
    ev.preventDefault();
    const gasto = num(f.gasto === "" ? "0" : f.gasto);
    if (!f.nome.trim() || !Number.isFinite(gasto) || gasto < 0) { avisos.push({ kind: "erro", title: "Informe o nome e um gasto válido (pode ser 0)." }); return; }
    setBusy(true);
    try { await api.finCampanha({ id: inicial?.id, nome: f.nome, canal: f.canal, data: f.data, gasto, obs: f.obs }); avisos.push({ kind: "ok", title: inicial ? "Campanha atualizada." : "Campanha cadastrada." }); aoFeito(); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui salvar." }); }
    finally { setBusy(false); }
  };
  return (
    <form className="aq-form" onSubmit={enviar}>
      <label>Nome<input value={f.nome} onChange={set("nome")} maxLength={120} placeholder="Webinar de 26/08" /></label>
      <label>Canal<select value={f.canal} onChange={set("canal")}>{canais.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <label>Data<input type="date" value={f.data} onChange={set("data")} /></label>
      <label>Gasto (R$)<input inputMode="decimal" value={f.gasto} onChange={set("gasto")} placeholder="50,00" /></label>
      <label className="aq-obs">Observação<input value={f.obs ?? ""} onChange={set("obs")} maxLength={400} placeholder="Anúncio no Instagram levando ao webinar" /></label>
      <div className="aq-acoes">
        <button type="submit" className="btn" disabled={busy}>{inicial ? "Salvar" : "Cadastrar campanha"}</button>
        {aoCancelar ? <button type="button" className="btn" onClick={aoCancelar}>Cancelar</button> : null}
      </div>
    </form>
  );
}

function Vincular({ p, c, aoFeito }) {
  const [sub, setSub] = React.useState("");
  const [padrao, setPadrao] = React.useState("");
  const [inicio, setInicio] = React.useState(c.data);
  const [busy, setBusy] = React.useState(false);
  const escolher = (e) => {
    const v = e.target.value;
    setSub(v);
    const s = p.semVinculo.find((x) => x.assinatura === v);
    if (s) setPadrao(String(s.nome).split(/\s+/)[0]);
  };
  const ligar = async () => {
    if (!sub) return;
    setBusy(true);
    try { await api.finOrigem({ assinatura: sub, campanhaId: c.id, padrao, inicio }); avisos.push({ kind: "ok", title: "Cliente ligado à campanha." }); setSub(""); aoFeito(); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui ligar." }); }
    finally { setBusy(false); }
  };
  if (!p.semVinculo.length) return <p className="muted">Todos os clientes ativos já estão ligados a uma campanha.</p>;
  return (
    <div className="aq-form aq-vinc">
      <label>Cliente que veio dela<select value={sub} onChange={escolher}><option value="">Escolha…</option>{p.semVinculo.map((s) => <option key={s.assinatura} value={s.assinatura}>{s.nome} ({brl(s.ticket)}/mês)</option>)}</select></label>
      <label>Nome nos pagamentos<input value={padrao} onChange={(e) => setPadrao(e.target.value)} maxLength={60} placeholder="Mirelle" /></label>
      <label>Primeiro pagamento<input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
      <div className="aq-acoes"><button type="button" className="btn" disabled={!sub || !padrao || busy} onClick={ligar}>Ligar à campanha</button></div>
      <small className="muted aq-dica">O “nome nos pagamentos” é o trecho que aparece no extrato do Inter ou no Stripe quando ela paga; é por ele que o Brain soma a receita dela.</small>
    </div>
  );
}

function Campanha({ p, c, recarregar, canais, hoje }) {
  const [edita, setEdita] = React.useState(false);
  const [ver, setVer] = React.useState(true);
  const remover = async () => {
    if (!window.confirm) return;
    try { await api.finCampanhaRemover(c.id); avisos.push({ kind: "ok", title: "Campanha removida." }); recarregar(); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui remover." }); }
  };
  const desligar = async (a) => {
    try { await api.finOrigem({ assinatura: a, campanhaId: null }); avisos.push({ kind: "ok", title: "Cliente desligado da campanha." }); recarregar(); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui desligar." }); }
  };
  if (edita) return <section className="panel span-3"><h2>Editar campanha</h2><CampanhaForm canais={canais} hoje={hoje} inicial={{ id: c.id, nome: c.nome, canal: c.canal, data: c.data, gasto: String(c.gasto).replace(".", ","), obs: c.obs ?? "" }} aoFeito={() => { setEdita(false); recarregar(); }} aoCancelar={() => setEdita(false)} /></section>;
  return (
    <section className="panel span-3">
      <h2>{c.nome} <small className="muted">· {c.canal} · {dmy(c.data)}</small></h2>
      {c.obs ? <p className="muted">{c.obs}</p> : null}
      {c.amostraPequena ? <p className="banner" role="note">Amostra pequena: {c.clientes} cliente{c.clientes === 1 ? "" : "s"}. Estes números mostram o que aconteceu, mas ainda não dá para projetar nada a partir deles (a conta passa a valer com {5} ou mais por campanha).</p> : null}
      <section className="kpis fin-kpis" aria-label={`Números de ${c.nome}`}>
        <Kpi r="Gasto" v={brl(c.gasto)} />
        <Kpi r="Clientes" v={c.clientes} s={`${c.clientesAtivos} ativo${c.clientesAtivos === 1 ? "" : "s"} · MRR ${brl(c.mrrGerado)}`} />
        <Kpi r="CAC" v={brl(c.cac)} s="Gasto ÷ clientes" />
        <Kpi r="Receita realizada" v={brl(c.receitaRealizada)} s={`Resultado ${brl(c.resultado)}`} cls={c.resultado >= 0 ? "t-ok" : "t-crit"} />
        <Kpi r="ROI realizado" v={pct(c.roiPct)} s={c.roiProjetadoPct !== null ? `Projetado ${pct(c.roiProjetadoPct)}` : "(receita − gasto) ÷ gasto"} cls={c.roiPct !== null && c.roiPct < 0 ? "t-crit" : ""} />
        <Kpi r="Payback" v={mes(c.paybackMeses)} s={c.ltvProjetadoPorCliente !== null ? `LTV projetado ${brl(c.ltvProjetadoPorCliente)} por cliente` : null} />
      </section>
      <button type="button" className="btn" onClick={() => setVer(!ver)} aria-expanded={ver}>{ver ? "Esconder clientes" : `Ver clientes (${c.clientes})`}</button>
      {ver ? (
        <>
          {c.lista.length ? (
            <div className="aq-rolagem">
              <table className="aq-tab">
                <thead><tr><th>Cliente</th><th>Mensalidade</th><th>Início</th><th>Pagamentos</th><th>Receita realizada</th><th>LTV projetado</th><th /></tr></thead>
                <tbody>
                  {c.lista.map((x) => (
                    <tr key={x.assinatura}>
                      <td><b>{x.nome}</b>{x.ativa ? "" : <small className="muted"> · inativa</small>}</td>
                      <td>{brl(x.ticket)}</td><td>{dmy(x.inicio)}</td>
                      <td title={x.pagamentos.map((y) => `${dmy(y.data)} ${brl(y.valor)} (${y.origem})`).join("\n")}>{x.pagamentos.length}</td>
                      <td>{brl(x.receitaRealizada)}</td><td>{brl(x.ltvProjetado)}</td>
                      <td><button type="button" className="btn" onClick={() => desligar(x.assinatura)}>Desligar</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted">Nenhum cliente ligado ainda.</p>}
          {c.lista.some((x) => x.pagamentos.length === 0) ? <p className="muted">Há cliente sem pagamento encontrado: confira o “nome nos pagamentos” e o extrato do Inter (importe o extrato recente).</p> : null}
          <Vincular p={p} c={c} aoFeito={recarregar} />
        </>
      ) : null}
      <div className="aq-acoes">
        <button type="button" className="btn" onClick={() => setEdita(true)}>Editar</button>
        <button type="button" className="btn" onClick={() => { if (window.confirm?.(`Remover a campanha “${c.nome}”? Os clientes ficam sem origem.`) !== false) remover(); }}>Remover</button>
      </div>
    </section>
  );
}

export function FinAquisicao() {
  const [p, setP] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [nova, setNova] = React.useState(false);
  const carregar = React.useCallback(() => { api.finAquisicao().then((x) => { setP(x); setErro(null); }).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar.")); }, []);
  React.useEffect(() => { carregar(); }, [carregar]);
  if (erro) return <p className="banner" role="alert">{erro}</p>;
  if (!p) return <p className="muted">Carregando…</p>;
  const s = p.saude, g = p.geral;
  return (
    <>
      <section className="panel span-3" aria-labelledby="aq-saude">
        <h2 id="aq-saude">Saúde do negócio</h2>
        <section className="kpis fin-kpis" aria-label="Indicadores de saúde">
          <Kpi r="MRR / ARR" v={brl(s.mrr)} s={`ARR ${brl(s.arr)} · ${s.clientesAtivos} clientes`} />
          <Kpi r="Ticket médio" v={brl(s.ticketMedio)} s="MRR ÷ clientes ativos" />
          <Kpi r="Churn mensal" v={pct(s.churnMensalPct)} s={s.churnMedido ? `Medido: ${s.cancelados90d} cancelamento(s) em 90 dias` : "Das premissas (nenhum cancelamento medido)"} />
          <Kpi r="LTV por cliente" v={brl(s.ltv)} s={s.vidaUsadaMeses ? `Ticket × ${mes(s.vidaUsadaMeses)} (teto: histórico dos clientes que ficaram${s.inicioBase ? ` desde ${dmy(s.inicioBase)}` : ""})` : "Ticket × vida"} />
          <Kpi r="LTV pela fórmula" v={brl(s.ltvFormula)} s={s.vidaMediaMeses && s.historicoMeses && s.vidaMediaMeses > s.historicoMeses ? `Ticket ÷ churn = ${mes(s.vidaMediaMeses)} de vida. Sem histórico para confirmar` : "Ticket ÷ churn"} cls="muted" />
          <Kpi r="Burn bruto" v={brl(s.burnBruto)} s={s.mesesConsiderados ? `Saídas por mês, média de ${s.mesesConsiderados} mês(es) fechado(s)` : "Sem mês fechado ainda"} />
          <Kpi r="Burn líquido" v={s.burnLiquido === null ? "—" : s.burnLiquido > 0 ? brl(s.burnLiquido) : `+${brl(-s.burnLiquido)}`} s={s.burnLiquido !== null && s.burnLiquido <= 0 ? "Caixa positivo: entra mais do que sai" : "Saídas − entradas por mês"} cls={s.burnLiquido !== null && s.burnLiquido > 0 ? "t-warn" : "t-ok"} />
          <Kpi r="Runway" v={s.runwayMeses === null ? (s.burnLiquido !== null && s.burnLiquido <= 0 ? "Sem burn" : "—") : mes(s.runwayMeses)} s={`Saldo no Inter ${brl(s.saldoInter)}`} />
          <Kpi r="Ponto de equilíbrio" v={brl(s.mrrEquilibrio)} s={s.faltaParaEquilibrio ? `Faltam ${brl(s.faltaParaEquilibrio)} de MRR` : s.mrrEquilibrio ? "MRR já cobre o custo mensal" : "Defina o custo mensal nas premissas"} />
        </section>
      </section>

      <section className="panel span-3" aria-labelledby="aq-geral">
        <h2 id="aq-geral">Aquisição, no geral</h2>
        {g.amostraPequena && g.clientesLigados ? <p className="banner" role="note">Amostra pequena: {g.clientesLigados} cliente{g.clientesLigados === 1 ? "" : "s"} ligado{g.clientesLigados === 1 ? "" : "s"} a campanhas. Use como registro, não como projeção.</p> : null}
        <section className="kpis fin-kpis" aria-label="Aquisição">
          <Kpi r="Gasto em campanhas" v={brl(g.gastoTotal)} />
          <Kpi r="CAC" v={brl(g.cacGeral)} s={`${g.clientesLigados} cliente(s) vindo(s) de campanhas`} />
          <Kpi r="ROI realizado" v={pct(g.roiGeralPct)} s={`Receita ${brl(g.receitaLigada)}`} cls={g.roiGeralPct !== null && g.roiGeralPct < 0 ? "t-crit" : ""} />
          <Kpi r="LTV realizado" v={brl(g.ltvRealizado)} s="Média paga pelos clientes ligados" />
          <Kpi r="LTV : CAC" v={g.ltvCac === null ? "—" : `${g.ltvCac.toLocaleString("pt-BR")}×`} s="LTV com teto ÷ CAC" />
          <Kpi r="Payback do CAC" v={mes(g.paybackMeses)} s="CAC ÷ ticket médio" />
        </section>
      </section>

      <section className="panel span-3" aria-labelledby="aq-camp">
        <h2 id="aq-camp">Campanhas e eventos</h2>
        <p className="muted">Cada webinar, anúncio, evento ou indicação com o que custou e os clientes que trouxe. É daqui que saem CAC, ROI e payback.</p>
        {nova ? <CampanhaForm canais={p.canais} hoje={p.hoje} aoFeito={() => { setNova(false); carregar(); }} aoCancelar={() => setNova(false)} /> : <button type="button" className="btn" onClick={() => setNova(true)}>Nova campanha ou evento</button>}
      </section>
      {p.campanhas.map((c) => <Campanha key={c.id} p={p} c={c} recarregar={carregar} canais={p.canais} hoje={p.hoje} />)}

      <section className="panel span-3" aria-labelledby="aq-notas">
        <h2 id="aq-notas">Como ler</h2>
        <ul className="plain notas">{p.notas.map((n, i) => <li key={i}>{n}</li>)}</ul>
      </section>
    </>
  );
}
