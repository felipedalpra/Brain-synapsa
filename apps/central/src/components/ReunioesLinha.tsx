// @ts-nocheck
// Reuniões em linha do tempo: o que foi discutido em cada reunião, o que saiu dela e em que estágio cada item está.
import * as React from "react";

const dm = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const diaTxt = (iso) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`); return `${SEMANA[d.getUTCDay()]}, ${dm(iso)}`; };
const TIPO_REU = { cliente: "Cliente", parceiro: "Parceiro", equipe: "Equipe", psicologa: "Psicóloga", investidor: "Investidor", outro: "Outro" };
const COR = { cliente: "#6ea1f2", parceiro: "#b08cf2", equipe: "#5fd3b0", psicologa: "#f0b86e", investidor: "#f2808e", outro: "#93a0c8" };
const GRUPOS = [["decisao", "Decisões"], ["estrategia", "Estratégia"], ["ideia", "Ideias"], ["tarefa", "Tarefas"], ["implementacao", "Implementação"], ["duvida", "Dúvidas em aberto"]];

/** Tira a linha de abertura padrão do resumo e separa em parágrafos. */
export const paragrafos = (resumo) => (resumo || "").split(/\n{2,}/).map((p) => p.trim()).filter((p) => p && !/^Resumo gerado por Claude/i.test(p));

const classeEtapa = (e) => (e === "aguardando" ? "etapa-aguardando" : e === "em andamento" || e === "na fila" ? "etapa-andamento" : e === "concluída" || e === "no Mapa" || e === "aprovado" ? "etapa-ok" : "etapa-cinza");
const rotuloEtapa = (e) => (e === "aguardando" ? "aguardando decisão" : e === "no Mapa" ? "aprovado, no Mapa" : e === "na fila" ? "aprovado, na fila do Planejamento" : e);

/** Se o Worker ainda não manda a etapa, deduz pelo status do item (a tarefa aprovada fica "na fila" até o Worker novo informar o andamento). */
const comEtapa = (reunioes) => reunioes.map((r) => ({ ...r, itens: r.itens.map((i) => (i.etapa ? i : { ...i, etapa: i.status === "proposto" ? "aguardando" : i.status === "descartado" ? "descartado" : (i.destino || "").startsWith("plan:") ? "na fila" : (i.destino || "").startsWith("mapa:") ? "no Mapa" : "aprovado" })) }));

export function contar(itens) {
  const c = { aguardando: 0, andamento: 0, concluido: 0, descartado: 0 };
  for (const i of itens) {
    if (i.etapa === "aguardando") c.aguardando++;
    else if (i.etapa === "descartado") c.descartado++;
    else if (i.etapa === "em andamento" || i.etapa === "na fila") c.andamento++;
    else c.concluido++;
  }
  return c;
}

function Barra({ itens }) {
  const c = contar(itens), t = itens.length || 1;
  const seg = [["aguardando", "#f0b86e"], ["andamento", "#6ea1f2"], ["concluido", "#5fd3b0"], ["descartado", "#556"]];
  return <div className="lt-barra" aria-hidden="true">{seg.map(([k, cor]) => (c[k] ? <i key={k} style={{ width: `${(c[k] / t) * 100}%`, background: cor }} /> : null))}</div>;
}

function Item({ i, agir }) {
  return (
    <li className={`lt-item${i.etapa === "descartado" ? " desc" : ""}`}>
      <div>
        <div>{i.texto}</div>
        <div className="pl-meta" style={{ marginTop: 4 }}>
          <span className={`pl-chip ${classeEtapa(i.etapa)}`}>{rotuloEtapa(i.etapa)}</span>
          {i.responsavel ? <span className="pl-chip">{i.responsavel}</span> : null}
        </div>
      </div>
      {agir ? (
        <div className="lt-acoes">
          {i.etapa === "aguardando" ? (
            <>
              <button type="button" className="btn btn-go" onClick={() => agir({ acao: "item_status", id: i.id, status: "aprovado" })}>Aprovar</button>
              <button type="button" className="pl-mini" onClick={() => agir({ acao: "item_status", id: i.id, status: "descartado" })}>Descartar</button>
            </>
          ) : i.etapa === "descartado" ? <button type="button" className="pl-mini" onClick={() => agir({ acao: "item_status", id: i.id, status: "proposto" })}>Reabrir</button> : null}
        </div>
      ) : null}
    </li>
  );
}

function ItensAgrupados({ itens, agir }) {
  return (
    <>
      {GRUPOS.map(([tipo, nome]) => {
        const l = itens.filter((i) => i.tipo === tipo);
        return l.length ? (
          <div key={tipo}>
            <div className="lt-sub">{nome} ({l.length})</div>
            <ul className="lt-itens">{l.map((i) => <Item key={i.id} i={i} agir={agir} />)}</ul>
          </div>
        ) : null;
      })}
    </>
  );
}

function CartaoLinha({ r, agir }) {
  const ps = paragrafos(r.resumo);
  const [tudo, setTudo] = React.useState(false);
  const vis = tudo ? ps : ps.slice(0, 1);
  return (
    <section className="panel lt-card" style={{ "--cor": COR[r.tipo] ?? COR.outro }}>
      <div className="seo-head">
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>{r.titulo}</h2>
          <div className="pl-meta" style={{ marginTop: 6 }}>
            <span className="pl-chip">{TIPO_REU[r.tipo] ?? r.tipo}</span>
            {r.cliente ? <span className="pl-chip">{r.cliente}</span> : null}
            <span className="pl-chip">{r.duracaoMin} min</span>
            {r.participantes.length ? <span className="pl-chip">{r.participantes.join(", ")}</span> : null}
          </div>
        </div>
        {r.url ? <a className="btn" href={r.url} target="_blank" rel="noreferrer">Tactiq</a> : null}
      </div>
      <div className="lt-sub">O que foi discutido</div>
      {ps.length ? (
        <div className="lt-resumo">
          {vis.map((p, k) => <p key={k}>{p}</p>)}
          {ps.length > 1 ? <button type="button" className="pl-mini" onClick={() => setTudo(!tudo)}>{tudo ? "Mostrar menos" : `Ler tudo (+${ps.length - 1})`}</button> : null}
        </div>
      ) : <p className="muted" style={{ margin: 0 }}>Ainda sem resumo. Peça para eu ler a transcrição desta reunião.</p>}
      {r.itens.length ? (
        <>
          <div className="lt-sub" style={{ marginBottom: 0 }}>O que saiu da reunião e em que estágio está</div>
          <Barra itens={r.itens} />
          <ItensAgrupados itens={r.itens} agir={agir} />
        </>
      ) : null}
    </section>
  );
}

export function LinhaDoTempo({ reunioes: bruto, agir }) {
  const reunioes = comEtapa(bruto);
  const todos = reunioes.flatMap((r) => r.itens);
  const c = contar(todos);
  const dias = [];
  for (const r of reunioes) { const d = r.em.slice(0, 10); const g = dias[dias.length - 1]; if (g && g.d === d) g.l.push(r); else dias.push({ d, l: [r] }); }
  return (
    <>
      <section className="panel">
        <div className="lt-kpis">
          <div className="kpi"><span>Aguardando decisão</span><b>{c.aguardando}</b><small>ideias, tarefas e decisões propostas</small></div>
          <div className="kpi"><span>Em andamento</span><b>{c.andamento}</b><small>aprovadas, na fila ou em curso</small></div>
          <div className="kpi"><span>Concluídas ou no Mapa</span><b>{c.concluido}</b><small>já resolvidas ou registradas</small></div>
          <div className="kpi"><span>Descartadas</span><b>{c.descartado}</b><small>não vão adiante</small></div>
        </div>
      </section>
      {dias.map((g) => (
        <div key={g.d}>
          <div className="lt-dia">{diaTxt(g.d)}</div>
          <div className="lt-trilho">{g.l.map((r) => <CartaoLinha key={r.id} r={r} agir={agir} />)}</div>
        </div>
      ))}
    </>
  );
}

export function PorCliente({ reunioes: bruto, agir }) {
  const reunioes = comEtapa(bruto);
  const mapa = new Map();
  for (const r of reunioes) { const k = (r.cliente || "").trim() || "Sem cliente definido"; if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(r); }
  const grupos = [...mapa.entries()].map(([nome, l]) => ({ nome, l, itens: l.flatMap((r) => r.itens) }));
  grupos.sort((a, b) => b.l[0].em.localeCompare(a.l[0].em));
  return (
    <>
      {grupos.map((g) => {
        const c = contar(g.itens);
        const ord = [...g.l].sort((a, b) => a.em.localeCompare(b.em));
        return (
          <section className="panel" key={g.nome}>
            <div className="lt-cli">
              <h2 style={{ margin: 0, fontSize: 17 }}>{g.nome}</h2>
              <span className="muted">{g.l.length} reunião(ões) · {c.aguardando} aguardando · {c.andamento} em andamento · {c.concluido} concluídas</span>
            </div>
            {g.itens.length ? <Barra itens={g.itens} /> : null}
            <div className="lt-sub">Como evoluiu</div>
            <div className="lt-mini">
              {ord.map((r) => { const p = paragrafos(r.resumo)[0]; return (
                <React.Fragment key={r.id}><span>{dm(r.em)}</span><span><b>{r.titulo}</b>{p ? ` — ${p.length > 220 ? `${p.slice(0, 220)}…` : p}` : ""}</span></React.Fragment>
              ); })}
            </div>
            <ItensAgrupados itens={g.itens.filter((i) => i.etapa !== "descartado")} agir={agir} />
          </section>
        );
      })}
    </>
  );
}
