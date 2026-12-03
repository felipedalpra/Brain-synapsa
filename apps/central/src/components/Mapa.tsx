// @ts-nocheck
// Mapa da empresa: grafo editável no estilo Obsidian. Arraste os pontos, crie novos, ligue um ao outro e escreva notas em cada um.
import * as React from "react";
import { api } from "../api";
import { avisos } from "./Avisos";

const COR = { empresa: "#eaf1ff", vertical: "#a38bda", produto: "#ee9ccb", cliente: "#5fd3b0", estrategia: "#6fdae6", canal: "#6ea1f2", parceria: "#f0b86e", meta: "#a5e08a", desafio: "#f2808e", ideia: "#93a0c8" };
const ROTULO = { empresa: "Empresa", vertical: "Vertical", produto: "Produto", cliente: "Clientes", estrategia: "Estratégia", canal: "Canal", parceria: "Parceria", meta: "Meta", desafio: "Desafio", ideia: "Ideia" };
const BASE = { empresa: 20, vertical: 14, produto: 8, cliente: 8, estrategia: 8, canal: 8, parceria: 8, meta: 8, desafio: 8, ideia: 7 };
const cortar = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// Organização automática (Fruchterman-Reingold): pontos se repelem, ligações puxam, e o conjunto esfria até assentar.
function organizarPosicoes(nos, ligacoes) {
  const P = new Map(nos.map((n, i) => [n.id, { x: n.x + (i % 7) * 0.7, y: n.y + (i % 5) * 0.9 }]));
  const K = 210;
  for (let it = 0; it < 500; it++) {
    const T = 90 * (1 - it / 500) + 1;
    const F = new Map(nos.map((n) => [n.id, { x: 0, y: 0 }]));
    for (let i = 0; i < nos.length; i++) {
      for (let j = i + 1; j < nos.length; j++) {
        const a = P.get(nos[i].id), b = P.get(nos[j].id);
        let dx = a.x - b.x, dy = a.y - b.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const f = (K * K) / d + (d < 140 ? (140 - d) * 3 : 0);
        // Rótulos são largos e baixos: se os textos se sobrepõem, empurra mais na vertical.
        const ex = 150 - Math.abs(dx), ey = 44 - Math.abs(dy);
        const sx = ex > 0 && ey > 0 ? ex * 0.4 * (dx >= 0 ? 1 : -1) : 0;
        const sy = ex > 0 && ey > 0 ? ey * 6 * (dy === 0 ? (i % 2 ? 1 : -1) : dy > 0 ? 1 : -1) : 0;
        dx /= d; dy /= d;
        F.get(nos[i].id).x += dx * f + sx; F.get(nos[i].id).y += dy * f + sy;
        F.get(nos[j].id).x -= dx * f + sx; F.get(nos[j].id).y -= dy * f + sy;
      }
    }
    for (const l of ligacoes) {
      const a = P.get(l.de), b = P.get(l.para);
      if (!a || !b) continue;
      let dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = (d * d) / K;
      dx /= d; dy /= d;
      F.get(l.de).x += dx * f; F.get(l.de).y += dy * f;
      F.get(l.para).x -= dx * f; F.get(l.para).y -= dy * f;
    }
    for (const n of nos) {
      const p = P.get(n.id), f = F.get(n.id);
      f.x -= p.x * 0.06; f.y -= p.y * 0.06;
      const m = Math.hypot(f.x, f.y) || 1;
      const passo = Math.min(m, T);
      p.x += (f.x / m) * passo; p.y += (f.y / m) * passo;
    }
  }
  return nos.map((n) => ({ id: n.id, x: Math.round(P.get(n.id).x), y: Math.round(P.get(n.id).y) }));
}
const erro = (e) => avisos.push({ kind: "erro", title: e instanceof Error ? e.message : "Não consegui salvar." });

export function Mapa() {
  const [d, setD] = React.useState(null);
  const [falha, setFalha] = React.useState(null);
  const [sel, setSel] = React.useState(null);
  const [ligando, setLigando] = React.useState(false);
  const [busca, setBusca] = React.useState("");
  const [v, setV] = React.useState({ x: 0, y: 0, k: 0.8 });
  const [apagar, setApagar] = React.useState(false);
  const svg = React.useRef(null);
  const drag = React.useRef(null);
  const svgNos = React.useRef(new Map());
  const vRef = React.useRef(v);
  vRef.current = v;

  const ajustar = React.useCallback((nos) => {
    const el = svg.current;
    if (!el || !nos.length) return;
    const r = el.getBoundingClientRect();
    const xs = nos.map((n) => n.x), ys = nos.map((n) => n.y);
    const minX = Math.min(...xs) - 120, maxX = Math.max(...xs) + 120, minY = Math.min(...ys) - 90, maxY = Math.max(...ys) + 90;
    const k = Math.max(0.08, Math.min(1.6, Math.min(r.width / (maxX - minX), r.height / (maxY - minY))));
    setV({ k, x: r.width / 2 - ((minX + maxX) / 2) * k, y: r.height / 2 - ((minY + maxY) / 2) * k });
  }, []);

  const carregar = React.useCallback((primeira) => {
    api.mapa().then((x) => { setD(x); setFalha(null); if (primeira) requestAnimationFrame(() => ajustar(x.nos)); }).catch((e) => setFalha(e instanceof Error ? e.message : "Erro ao carregar."));
  }, [ajustar]);
  React.useEffect(() => { carregar(true); }, [carregar]);

  // Zoom com a roda, mantendo o ponto sob o mouse parado. Precisa de listener não passivo.
  React.useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const roda = (ev) => {
      ev.preventDefault();
      const r = el.getBoundingClientRect();
      const px = ev.clientX - r.left, py = ev.clientY - r.top;
      const cur = vRef.current;
      const k = Math.max(0.08, Math.min(3, cur.k * Math.exp(-ev.deltaY * 0.0015)));
      setV({ k, x: px - ((px - cur.x) / cur.k) * k, y: py - ((py - cur.y) / cur.k) * k });
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, [d !== null]);

  const mundo = (ev) => { const r = svg.current.getBoundingClientRect(); return { x: (ev.clientX - r.left - vRef.current.x) / vRef.current.k, y: (ev.clientY - r.top - vRef.current.y) / vRef.current.k }; };
  const zoom = (f) => { const el = svg.current.getBoundingClientRect(); const cur = vRef.current; const k = Math.max(0.08, Math.min(3, cur.k * f)); const px = el.width / 2, py = el.height / 2; setV({ k, x: px - ((px - cur.x) / cur.k) * k, y: py - ((py - cur.y) / cur.k) * k }); };

  const grau = React.useMemo(() => { const g = {}; if (d) for (const l of d.ligacoes) { g[l.de] = (g[l.de] || 0) + 1; g[l.para] = (g[l.para] || 0) + 1; } return g; }, [d]);
  const vizinhos = React.useMemo(() => { const m = {}; if (d) for (const l of d.ligacoes) { (m[l.de] ||= new Set()).add(l.para); (m[l.para] ||= new Set()).add(l.de); } return m; }, [d]);

  if (falha) return <p className="banner" role="alert">{falha}</p>;
  if (!d) return <p className="muted">Carregando…</p>;

  const porId = new Map(d.nos.map((n) => [n.id, n]));
  const no = sel !== null ? porId.get(sel) : null;
  const q = busca.trim().toLowerCase();
  const casa = (n) => !q || n.titulo.toLowerCase().includes(q) || (n.notas || "").toLowerCase().includes(q);
  const raio = (n) => Math.max((BASE[n.tipo] || 7) + Math.min(6, (grau[n.id] || 0) * 0.7), (n.tipo === "empresa" ? 9 : n.tipo === "vertical" ? 7 : 5) / v.k);
  const fonte = (grande) => { const px = v.k < 0.45 ? (grande ? 12 : 9.5) : grande ? 14 : 11.5; return Math.min(120, px / Math.max(v.k, 0.08)); };
  const foco = no ? new Set([no.id, ...(vizinhos[no.id] || [])]) : null;

  const noPonteiro = (ev, n) => {
    ev.stopPropagation();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    const w = mundo(ev);
    drag.current = { tipo: "no", id: n.id, ox: w.x - n.x, oy: w.y - n.y, sx: ev.clientX, sy: ev.clientY, moveu: false };
  };
  const fundoPonteiro = (ev) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { tipo: "pan", sx: ev.clientX, sy: ev.clientY, vx: vRef.current.x, vy: vRef.current.y, moveu: false };
  };
  const mover = (ev) => {
    const g = drag.current;
    if (!g) return;
    if (Math.abs(ev.clientX - g.sx) + Math.abs(ev.clientY - g.sy) > 3) g.moveu = true;
    if (!g.moveu) return;
    if (g.tipo === "pan") setV({ ...vRef.current, x: g.vx + ev.clientX - g.sx, y: g.vy + ev.clientY - g.sy });
    else { const w = mundo(ev); setD((o) => ({ ...o, nos: o.nos.map((n) => (n.id === g.id ? { ...n, x: Math.round(w.x - g.ox), y: Math.round(w.y - g.oy) } : n)) })); }
  };
  const soltar = (ev) => {
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    if (g.tipo === "pan") { if (!g.moveu) { setSel(null); setLigando(false); setApagar(false); } return; }
    if (g.moveu) {
      const n = porIdAtual(g.id);
      if (n) api.mapaNo({ id: n.id, x: n.x, y: n.y }).catch((e) => { erro(e); carregar(false); });
      return;
    }
    clicar(g.id);
  };
  const porIdAtual = (id) => svgNos.current.get(id);
  svgNos.current = porId;

  const clicar = async (id) => {
    if (ligando && sel !== null && id !== sel) {
      try { await api.mapaLigacao({ de: sel, para: id }); setLigando(false); carregar(false); avisos.push({ kind: "ok", title: "Pontos ligados." }); } catch (e) { erro(e); }
      return;
    }
    setSel(id); setLigando(false); setApagar(false);
  };

  const organizar = async () => {
    const novas = organizarPosicoes(d.nos, d.ligacoes);
    const mapa = new Map(novas.map((p) => [p.id, p]));
    const nos = d.nos.map((n) => ({ ...n, ...mapa.get(n.id) }));
    setD((o) => ({ ...o, nos }));
    ajustar(nos);
    try { await api.mapaPosicoes(novas); } catch (e) { erro(e); carregar(false); }
  };
  const criar = async (filhoDe) => {
    const r = svg.current.getBoundingClientRect();
    const pai = filhoDe !== undefined ? porId.get(filhoDe) : null;
    let x, y;
    if (pai) { const a = Math.random() * Math.PI * 2; x = Math.round(pai.x + Math.cos(a) * 150); y = Math.round(pai.y + Math.sin(a) * 150); }
    else { x = Math.round((r.width / 2 - v.x) / v.k + (Math.random() - 0.5) * 60); y = Math.round((r.height / 2 - v.y) / v.k + (Math.random() - 0.5) * 60); }
    try {
      const { id } = await api.mapaNo({ titulo: "Novo ponto", tipo: pai ? pai.tipo === "vertical" || pai.tipo === "empresa" ? "ideia" : pai.tipo : "ideia", x, y, ligarA: pai ? pai.id : undefined });
      const novo = await api.mapa(); setD(novo); setSel(id); setApagar(false);
    } catch (e) { erro(e); }
  };
  const salvar = async (campos) => {
    const antes = d;
    setD((o) => ({ ...o, nos: o.nos.map((n) => (n.id === no.id ? { ...n, ...campos } : n)) }));
    try { await api.mapaNo({ id: no.id, ...campos }); } catch (e) { erro(e); setD(antes); }
  };
  const excluir = async () => {
    try { await api.mapaNoRemover(no.id); setSel(null); setApagar(false); carregar(false); } catch (e) { erro(e); }
  };
  const rotular = async (l, rotulo) => {
    if (rotulo === l.rotulo) return;
    setD((o) => ({ ...o, ligacoes: o.ligacoes.map((x) => (x.id === l.id ? { ...x, rotulo } : x)) }));
    try { await api.mapaLigacao({ id: l.id, rotulo }); } catch (e) { erro(e); carregar(false); }
  };
  const desligar = async (l) => { try { await api.mapaLigacaoRemover(l.id); carregar(false); } catch (e) { erro(e); } };

  const ligsDe = no ? d.ligacoes.filter((l) => l.de === no.id || l.para === no.id) : [];
  const mostraRotulos = v.k > 1.15;

  return (
    <div className="mapa">
      <div className="mapa-barra">
        <input type="search" className="mapa-busca" placeholder="Buscar ponto ou nota" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar no mapa" />
        <button type="button" className="btn" onClick={() => criar()}>Novo ponto</button>
        <button type="button" className="btn" onClick={() => ajustar(d.nos)}>Ver tudo</button>
        <button type="button" className="btn" onClick={organizar}>Organizar</button>
        <button type="button" className="btn" onClick={() => zoom(1.25)} aria-label="Aproximar">+</button>
        <button type="button" className="btn" onClick={() => zoom(0.8)} aria-label="Afastar">−</button>
        <span className="muted mapa-dica">{ligando ? "Clique no ponto que quer ligar." : "Arraste os pontos e o fundo. Roda do mouse dá zoom."}</span>
      </div>
      <div className="mapa-corpo">
        <svg ref={svg} className="mapa-svg" onPointerDown={fundoPonteiro} onPointerMove={mover} onPointerUp={soltar} role="img" aria-label="Mapa das verticais da Synapsa">
          <g transform={`translate(${v.x} ${v.y}) scale(${v.k})`}>
            {d.ligacoes.map((l) => {
              const a = porId.get(l.de), b = porId.get(l.para);
              if (!a || !b) return null;
              const ativa = no && (l.de === no.id || l.para === no.id);
              const apagada = (foco && !ativa) || (q && !(casa(a) || casa(b)));
              return (
                <g key={l.id} opacity={apagada ? 0.12 : 1}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ativa ? "#a38bda" : "rgba(147,160,200,0.38)"} strokeWidth={ativa ? 2 : 1.2} />
                  {l.rotulo && (ativa || mostraRotulos) ? <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} textAnchor="middle" className="mapa-rot">{cortar(l.rotulo, 34)}</text> : null}
                </g>
              );
            })}
            {d.nos.map((n) => {
              const r = raio(n);
              const apagado = (foco && !foco.has(n.id)) || (q && !casa(n));
              const ativo = no && no.id === n.id;
              const rotuloVisivel = foco ? foco.has(n.id) : q ? casa(n) : v.k > 0.75 || (v.k > 0.4 && (grau[n.id] || 0) >= 3) || n.tipo === "empresa" || n.tipo === "vertical" || ativo;
              const grande = n.tipo === "empresa" || n.tipo === "vertical";
              return (
                <g key={n.id} opacity={apagado ? 0.18 : 1} onPointerDown={(ev) => noPonteiro(ev, n)} className="mapa-no" tabIndex={0} role="button" aria-label={`${n.titulo}, ${ROTULO[n.tipo] || n.tipo}`} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); clicar(n.id); } }}>
                  {ativo ? <circle cx={n.x} cy={n.y} r={r + 6} fill="none" stroke={COR[n.tipo]} strokeOpacity="0.55" strokeWidth="2" /> : null}
                  <title>{n.titulo}</title>
                  <circle cx={n.x} cy={n.y} r={r} fill={COR[n.tipo] || COR.ideia} />
                  {rotuloVisivel ? <text x={n.x} y={n.y + r + fonte(grande) + 2} textAnchor="middle" fontSize={fonte(grande)} className={`mapa-tit ${grande ? "grande" : ""}`}>{cortar(n.titulo, 30)}</text> : null}
                </g>
              );
            })}
          </g>
        </svg>

        <aside className="mapa-lado" aria-label="Detalhes do ponto">
          {no ? (
            <div key={no.id} className="mapa-ficha">
              <label>Título<input defaultValue={no.titulo} maxLength={80} onBlur={(e) => { const t = e.target.value.trim(); if (t && t !== no.titulo) salvar({ titulo: t }); else e.target.value = no.titulo; }} /></label>
              <label>Tipo<select value={no.tipo} onChange={(e) => salvar({ tipo: e.target.value })}>{d.tipos.map((t) => <option key={t} value={t}>{ROTULO[t] || t}</option>)}</select></label>
              <label>Notas<textarea defaultValue={no.notas} rows={9} maxLength={4000} onBlur={(e) => { if (e.target.value !== no.notas) salvar({ notas: e.target.value }); }} placeholder="Escreva o que for útil sobre este ponto." /></label>
              <div className="mapa-acoes">
                <button type="button" className="btn" onClick={() => criar(no.id)}>Novo ponto ligado</button>
                <button type="button" className={`btn ${ligando ? "ativo" : ""}`} onClick={() => setLigando(!ligando)}>{ligando ? "Cancelar ligação" : "Ligar a outro ponto"}</button>
              </div>
              <h3>Ligações ({ligsDe.length})</h3>
              {ligsDe.length ? (
                <ul className="mapa-ligs">
                  {ligsDe.map((l) => {
                    const outro = porId.get(l.de === no.id ? l.para : l.de);
                    return (
                      <li key={l.id}>
                        <button type="button" className="mapa-ir" onClick={() => setSel(outro.id)}>{outro?.titulo}</button>
                        <input defaultValue={l.rotulo} maxLength={60} placeholder="relação (opcional)" aria-label={`Relação com ${outro?.titulo}`} onBlur={(e) => rotular(l, e.target.value.trim())} />
                        <button type="button" className="btn" onClick={() => desligar(l)} aria-label={`Desligar de ${outro?.titulo}`}>Desligar</button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="muted">Este ponto ainda não está ligado a nada.</p>}
              <div className="mapa-acoes">
                {apagar ? (
                  <>
                    <button type="button" className="btn perigo" onClick={excluir}>Confirmar exclusão</button>
                    <button type="button" className="btn" onClick={() => setApagar(false)}>Cancelar</button>
                  </>
                ) : <button type="button" className="btn" onClick={() => setApagar(true)}>Excluir ponto</button>}
              </div>
            </div>
          ) : (
            <div className="mapa-vazio">
              <h3>Mapa da Synapsa</h3>
              <p className="muted">{d.nos.length} pontos, {d.ligacoes.length} ligações. Clique em um ponto para ver e editar as notas, ligar a outros ou criar novos.</p>
              <ul className="mapa-leg">{Object.keys(COR).map((t) => <li key={t}><i style={{ background: COR[t] }} />{ROTULO[t]}</li>)}</ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
