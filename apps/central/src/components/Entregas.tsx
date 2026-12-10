// @ts-nocheck
// Entregas (subaba do CRM): o andamento de cada projeto dos clientes, com marcos tirados do contrato, estágio, dias úteis até o prazo e o dinheiro ligado ao marco.
import * as React from "react";
import { api } from "../api";
import { useBrain } from "../store";
import { avisos } from "./Avisos";

const dm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "sem data");
const brl = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const SIT = { ok: ["No prazo", ""], atencao: ["Prazo perto", "amb"], atrasado: ["Atrasado", "perigo"], entregue: ["Entregue", ""], sem_prazo: ["Sem prazo definido", ""] };
const uteis = (n) => (n === 0 ? "vence hoje" : n > 0 ? `${n} dia${n > 1 ? "s" : ""} útil${n > 1 ? "eis" : ""}` : `${-n} dia${n < -1 ? "s" : ""} útil${n < -1 ? "eis" : ""} de atraso`);

function Marco({ m, agir }) {
  const feito = m.status === "concluido";
  return (
    <li className="pl-item">
      <div className="pl-linha">
        <button type="button" className={`pl-marca pl-${feito ? "concluida" : m.status}`} role="checkbox" aria-checked={feito ? "true" : m.status === "andamento" ? "mixed" : "false"}
          aria-label={`${feito ? "Reabrir" : "Concluir"}: ${m.titulo}`} onClick={() => agir({ acao: "marco_status", id: m.id, status: feito ? "pendente" : "concluido" })}>
          {feito ? "✓" : m.status === "andamento" ? "–" : ""}
        </button>
        <div className="pl-corpo">
          <span className={`pl-titulo${feito ? " feito" : ""}`}>{m.titulo}</span>
          <div className="pl-meta">
            {m.prazo ? <span className={`pl-chip${m.atrasado ? " amb" : ""}`}>{m.atrasado ? "atrasado desde" : "prazo"} {dm(m.prazo)}{m.diasParaPrazo != null && m.diasParaPrazo >= 0 ? ` · ${uteis(m.diasParaPrazo)}` : ""}</span> : null}
            {m.status === "andamento" ? <span className="pl-chip amb">em andamento</span> : null}
            {feito && m.concluidoEm ? <span className="pl-chip">concluído em {dm(m.concluidoEm)}</span> : null}
            {m.valor ? <span className="pl-chip">{brl(m.valor)}: {m.valorRotulo}</span> : null}
            <span className="pl-chip">{m.fonte}</span>
          </div>
        </div>
        {!feito ? <button type="button" className="pl-mini" onClick={() => agir({ acao: "marco_status", id: m.id, status: m.status === "andamento" ? "pendente" : "andamento" })}>{m.status === "andamento" ? "Voltar a pendente" : "Em andamento"}</button> : null}
      </div>
    </li>
  );
}

function Cartao({ p, agir }) {
  const [aberto, setAberto] = React.useState(p.status === "andamento");
  const [novo, setNovo] = React.useState("");
  const pct = p.progresso.total ? (p.progresso.feitos / p.progresso.total) * 100 : 0;
  const [rotulo, cls] = SIT[p.situacao];
  return (
    <section className="panel">
      <div className="seo-head">
        <div>
          <h2 style={{ margin: 0 }}>{p.cliente} <span className={`pl-chip ${cls}`}>{rotulo}</span>{p.pausadoDesde ? <span className="pl-chip amb"> relógio pausado desde {dm(p.pausadoDesde)}</span> : null}</h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>{p.nome}{p.contratoEm ? ` · contrato de ${dm(p.contratoEm)}` : ""}{p.mensal ? ` · ${brl(p.mensal)}/mês` : ""}</p>
        </div>
        <button type="button" className="btn" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>{aberto ? "Recolher" : "Abrir"}</button>
      </div>
      <div className="kpis seo-kpis" style={{ marginTop: 12 }}>
        <div className="kpi"><span>Estágio</span><b style={{ fontSize: 15 }}>{p.estagio}</b><small>{p.progresso.feitos} de {p.progresso.total} marcos concluídos</small>
          <span className="pl-barra"><i style={{ width: `${pct}%`, background: "var(--ok)" }} /></span></div>
        <div className="kpi"><span>Prazo final</span>
          <b>{p.status === "entregue" ? "Entregue" : p.limite ? dm(p.limite) : "—"}</b>
          <small>{p.status === "entregue" ? (p.entregueEm ? `em ${dm(p.entregueEm)}` : "") : p.diasRestantes != null ? uteis(p.diasRestantes) : "defina o início da contagem"}{p.prazoUteis != null && p.status !== "entregue" ? ` · ${p.prazoUteis} dias úteis contratados${p.pausaUteis ? ` + ${p.pausaUteis} de pausa` : ""}` : ""}</small></div>
        <div className="kpi"><span>A receber ligado às entregas</span><b>{p.aReceber ? brl(p.aReceber) : "—"}</b><small>{p.aReceber ? "vence quando o marco for aceito" : "nada pendente"}</small></div>
      </div>
      {aberto ? (
        <>
          {p.notas ? <p className="muted" style={{ marginTop: 12 }}>{p.notas}</p> : null}
          <ul className="pl-lista" style={{ marginTop: 8 }}>{p.marcos.map((m) => <Marco key={m.id} m={m} agir={agir} />)}</ul>
          <div className="pl-nova">
            <input className="pl-input" placeholder="Novo marco" value={novo} maxLength={200} onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && novo.trim()) { agir({ acao: "marco_criar", projeto: p.id, titulo: novo }); setNovo(""); } }} aria-label="Novo marco" />
            <button type="button" className="btn" onClick={() => { if (novo.trim()) { agir({ acao: "marco_criar", projeto: p.id, titulo: novo }); setNovo(""); } }}>Adicionar marco</button>
          </div>
          <div className="pl-nova">
            <label className="muted" htmlFor={`ini-${p.id}`}>Início da contagem do prazo</label>
            <input id={`ini-${p.id}`} type="date" className="pl-input" style={{ flex: "0 0 auto" }} defaultValue={p.inicio ?? ""} onBlur={(e) => { if (e.target.value && e.target.value !== p.inicio) agir({ acao: "inicio", projeto: p.id, inicio: e.target.value }); }} />
            {p.status === "andamento" ? (p.pausadoDesde
              ? <button type="button" className="btn btn-go" onClick={() => agir({ acao: "retomar", projeto: p.id })}>Retomar relógio</button>
              : <button type="button" className="btn" title="Use quando o atraso é do cliente: os dias parados somam ao prazo" onClick={() => agir({ acao: "pausar", projeto: p.id })}>Pausar relógio (atraso do cliente)</button>) : null}
            {p.status === "andamento"
              ? <button type="button" className="btn btn-go" onClick={() => agir({ acao: "entregue", projeto: p.id })}>Marcar como entregue</button>
              : <button type="button" className="btn" onClick={() => agir({ acao: "reabrir", projeto: p.id })}>Reabrir</button>}
          </div>
        </>
      ) : null}
    </section>
  );
}

export function Entregas() {
  const { live } = useBrain();
  const [d, setD] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  React.useEffect(() => {
    if (!live) return;
    api.entregas().then((x) => { setD(x); setErro(null); }).catch((e) => setErro(e instanceof Error ? e.message : "Erro ao carregar."));
  }, [live]);
  const agir = async (corpo) => {
    try { setD(await api.entregasAcao(corpo)); }
    catch (e) { avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não deu certo." }); }
  };
  if (!live) return <p className="empty">As entregas aparecem quando o Brain está conectado.</p>;
  if (erro) return <p className="empty">{erro}</p>;
  if (!d) return <p className="empty">Carregando…</p>;
  const r = d.resumo;
  return (
    <div className="page">
      <header className="page-head">
        <h1>Entregas</h1>
        <p>O andamento de cada projeto de cliente: marcos tirados do contrato, estágio, dias úteis até o prazo e o dinheiro que depende de cada aceite.</p>
      </header>
      <div className="stack">
        <section className="panel">
          <div className="kpis seo-kpis">
            <div className="kpi"><span>Em andamento</span><b>{r.andamento}</b><small>{r.entregues} já entregue{r.entregues === 1 ? "" : "s"}</small></div>
            <div className="kpi"><span>Prazo perto ou estourado</span><b>{r.atencao + r.atrasados}</b><small>{r.atrasados} atrasado{r.atrasados === 1 ? "" : "s"}, {r.atencao} com até 5 dias úteis</small></div>
            <div className="kpi"><span>A receber ligado a entregas</span><b>{r.aReceber ? brl(r.aReceber) : "—"}</b><small>parcelas que dependem de aceite</small></div>
          </div>
        </section>
        {d.projetos.map((p) => <Cartao key={p.id} p={p} agir={agir} />)}
      </div>
    </div>
  );
}
