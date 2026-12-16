// @ts-nocheck
// Reuniões (subaba do CRM): o que foi dito e o que saiu de cada reunião. Os itens chegam como proposta; só viram tarefa ou ponto do Mapa quando você aprova.
import * as React from "react";
import { api } from "../api";
import { useBrain } from "../store";
import { avisos } from "./Avisos";
import { LinhaDoTempo, PorCliente } from "./ReunioesLinha";

const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const TIPO_ITEM = { tarefa: "Tarefa", implementacao: "Implementação", ideia: "Ideia", estrategia: "Estratégia", decisao: "Decisão", duvida: "Dúvida em aberto" };
const TIPO_REU = { cliente: "Cliente", parceiro: "Parceiro", equipe: "Equipe", psicologa: "Psicóloga", investidor: "Investidor", outro: "Outro" };
const DESTINO = (d) => (d.startsWith("plan:") ? "virou tarefa no Planejamento" : d.startsWith("mapa:") ? "foi para o Mapa" : "");

function Proposta({ p, agir }) {
  const [ed, setEd] = React.useState(false);
  const [v, setV] = React.useState(p.texto);
  const salvar = () => { setEd(false); if (v.trim() && v.trim() !== p.texto) agir({ acao: "item_editar", id: p.id, texto: v }); else setV(p.texto); };
  return (
    <li className="pl-item">
      <div className="pl-linha">
        <div className="pl-corpo">
          {ed ? <input className="pl-input pl-edit" autoFocus value={v} maxLength={500} onChange={(e) => setV(e.target.value)} onBlur={salvar} onKeyDown={(e) => { if (e.key === "Enter") salvar(); if (e.key === "Escape") { setV(p.texto); setEd(false); } }} aria-label="Texto do item" />
            : <button type="button" className="pl-titulo" onClick={() => setEd(true)} title="Clique para editar">{p.texto}</button>}
          <div className="pl-meta"><span className="pl-chip amb">{TIPO_ITEM[p.tipo] ?? p.tipo}</span>{p.responsavel ? <span className="pl-chip">{p.responsavel}</span> : null}<span className="pl-chip">{p.reuniao}, {dm(p.em)}</span></div>
        </div>
        <select className="pl-sel" value={p.tipo} onChange={(e) => agir({ acao: "item_editar", id: p.id, tipo: e.target.value })} aria-label="Tipo do item">{Object.entries(TIPO_ITEM).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select>
        <button type="button" className="btn btn-go" onClick={() => agir({ acao: "item_status", id: p.id, status: "aprovado" })}>Aprovar</button>
        <button type="button" className="pl-mini" onClick={() => agir({ acao: "item_status", id: p.id, status: "descartado" })}>Descartar</button>
      </div>
    </li>
  );
}

function Cartao({ r, agir }) {
  const [aberto, setAberto] = React.useState(false);
  const [det, setDet] = React.useState(null);
  const [cli, setCli] = React.useState(r.cliente);
  const [conf, setConf] = React.useState(false);
  const verTranscricao = async () => {
    try { setDet(await api.reuniaoVer(r.id)); } catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não deu certo." }); }
  };
  return (
    <section className="panel">
      <div className="seo-head">
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>{r.titulo}</h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>{dm(r.em)} · {r.duracaoMin} min · {r.participantes.join(", ") || "sem participantes"}</p>
          <div className="pl-meta" style={{ marginTop: 6 }}><span className="pl-chip">{TIPO_REU[r.tipo] ?? r.tipo}</span>{r.cliente ? <span className="pl-chip">{r.cliente}</span> : null}{r.itens.filter((i) => i.status === "proposto").length ? <span className="pl-chip amb">{r.itens.filter((i) => i.status === "proposto").length} para aprovar</span> : null}</div>
        </div>
        <button type="button" className="btn" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>{aberto ? "Recolher" : "Abrir"}</button>
      </div>
      {aberto ? (
        <>
          <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.55, marginTop: 12 }}>{r.resumo || "Sem resumo."}</p>
          {r.itens.length ? (
            <ul className="pl-lista">{r.itens.map((i) => (
              <li key={i.id} className="pl-item"><div className="pl-linha"><div className="pl-corpo"><span className={`pl-titulo${i.status === "descartado" ? " feito" : ""}`}>{i.texto}</span>
                <div className="pl-meta"><span className="pl-chip">{TIPO_ITEM[i.tipo] ?? i.tipo}</span><span className={`pl-chip${i.status === "proposto" ? " amb" : ""}`}>{i.status === "proposto" ? "aguardando" : i.status}</span>{DESTINO(i.destino) ? <span className="pl-chip">{DESTINO(i.destino)}</span> : null}</div></div>
                {i.status === "descartado" ? <button type="button" className="pl-mini" onClick={() => agir({ acao: "item_status", id: i.id, status: "proposto" })}>Reabrir</button> : null}</div></li>
            ))}</ul>
          ) : null}
          <div className="pl-nova">
            <label className="muted" htmlFor={`cl-${r.id}`}>Cliente ou parceiro</label>
            <input id={`cl-${r.id}`} className="pl-input" style={{ flex: "0 1 200px" }} value={cli} maxLength={80} onChange={(e) => setCli(e.target.value)} onBlur={() => { if (cli.trim() !== r.cliente) agir({ acao: "editar", id: r.id, cliente: cli }); }} placeholder="ex.: CDH" />
            <select className="pl-sel" value={r.tipo} onChange={(e) => agir({ acao: "editar", id: r.id, tipo: e.target.value })} aria-label="Tipo da reunião">{Object.entries(TIPO_REU).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            {r.temTranscricao ? <button type="button" className="btn" onClick={() => (det ? setDet(null) : verTranscricao())}>{det ? "Esconder transcrição" : "Ver transcrição"}</button> : <span className="muted">transcrição não guardada</span>}
            {r.url ? <a className="btn" href={r.url} target="_blank" rel="noreferrer">Abrir no Tactiq</a> : null}
            {conf ? <button type="button" className="btn perigo" onClick={() => agir({ acao: "remover", id: r.id })} onBlur={() => setConf(false)}>Confirmar: apagar do Brain</button> : <button type="button" className="pl-mini" onClick={() => setConf(true)}>Apagar</button>}
          </div>
          {det ? <pre style={{ whiteSpace: "pre-wrap", maxHeight: 360, overflow: "auto", fontSize: 13, lineHeight: 1.5, marginTop: 10 }}>{det.transcricao || "Sem transcrição."}</pre> : null}
        </>
      ) : null}
    </section>
  );
}

export function Reunioes() {
  const { live } = useBrain();
  const [d, setD] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [tipo, setTipo] = React.useState("");
  const [q, setQ] = React.useState("");
  const [vista, setVista] = React.useState("linha");
  const carregar = React.useCallback(() => {
    if (!live) return;
    api.reunioes(tipo, q).then((x) => { setD(x); setErro(null); }).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar."));
  }, [live, tipo, q]);
  React.useEffect(() => { const t = setTimeout(carregar, q ? 250 : 0); return () => clearTimeout(t); }, [carregar]);
  const agir = async (corpo) => {
    try { await api.reunioesAcao(corpo); carregar(); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não deu certo." }); }
  };
  if (!live) return <p className="empty">As reuniões aparecem quando o Brain está conectado.</p>;
  if (erro) return <p className="empty">{erro}</p>;
  if (!d) return <p className="empty">Carregando…</p>;
  const r = d.resumo;
  return (
    <div className="page">
      <header className="page-head">
        <h1>Reuniões</h1>
        <p>O que foi dito nas reuniões gravadas no Tactiq e o que saiu delas. Tarefas, ideias e decisões chegam como proposta: ao aprovar, a tarefa vai para o Planejamento e o resto entra no Mapa, no ponto do cliente. O Jarvis também consulta tudo daqui.</p>
      </header>
      <div className="stack">
        <section className="panel">
          <div className="kpis seo-kpis">
            <div className="kpi"><span>Reuniões no Brain</span><b>{r.reunioes}</b><small>{r.semana} nos últimos 7 dias</small></div>
            <div className="kpi"><span>Para aprovar</span><b>{r.paraAprovar}</b><small>tarefas, ideias e decisões propostas</small></div>
            <div className="kpi"><span>Já aprovados</span><b>{r.aprovados}</b><small>viraram tarefa ou ponto do Mapa</small></div>
          </div>
        </section>
        <section className="panel">
          <div className="seo-chips" role="group" aria-label="Forma de ver as reuniões">
            {[["linha", "Linha do tempo"], ["cliente", "Por cliente"], ["lista", "Lista"]].map(([k, n]) => <button key={k} type="button" className={vista === k ? "on" : ""} aria-pressed={vista === k} onClick={() => setVista(k)}>{n}</button>)}
          </div>
        </section>
        {vista === "lista" && d.propostas.length ? (
          <section className="panel">
            <h2>Para aprovar</h2>
            <p className="muted">Clique no texto para editar antes de aprovar. Nada sai daqui sem o seu aprovar.</p>
            <ul className="pl-lista">{d.propostas.map((p) => <Proposta key={p.id} p={p} agir={agir} />)}</ul>
          </section>
        ) : null}
        <section className="panel">
          <div className="seo-filtros">
            <div className="seo-chips" role="group">
              <button type="button" className={!tipo ? "on" : ""} aria-pressed={!tipo} onClick={() => setTipo("")}>Todas</button>
              {Object.entries(TIPO_REU).map(([k, n]) => <button key={k} type="button" className={tipo === k ? "on" : ""} aria-pressed={tipo === k} onClick={() => setTipo(k)}>{n}</button>)}
            </div>
            <input className="pl-input" style={{ flex: "0 1 260px" }} placeholder="Buscar por assunto ou pessoa" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar reuniões" />
          </div>
        </section>
        {d.reunioes.length && vista === "linha" ? <LinhaDoTempo reunioes={d.reunioes} agir={agir} /> : d.reunioes.length && vista === "cliente" ? <PorCliente reunioes={d.reunioes} agir={agir} /> : d.reunioes.length ? d.reunioes.map((x) => <Cartao key={x.id} r={x} agir={agir} />) : <p className="empty">{r.reunioes ? "Nenhuma reunião com esse filtro." : "Ainda não há reuniões. Elas chegam quando eu leio o Tactiq e envio para cá."}</p>}
      </div>
    </div>
  );
}
