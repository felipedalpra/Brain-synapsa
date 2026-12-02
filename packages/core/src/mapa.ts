// Mapa da empresa: um grafo editável (no estilo Obsidian) com as verticais da Synapsa, seus produtos, clientes, parcerias e metas.
// Cada nó tem título, notas e tipo; as ligações dizem como um ponto se relaciona com outro. Tudo editável pela Central.
import { BrainError, type Brain } from "./brain";
import { row, rows, run } from "./sql";

export const TIPOS_NO = ["empresa", "vertical", "produto", "cliente", "estrategia", "canal", "parceria", "meta", "desafio", "ideia"] as const;
type Tipo = (typeof TIPOS_NO)[number];

interface No { id: number; titulo: string; notas: string; tipo: string; x: number; y: number; criado_em: number; atualizado_em: number }
interface Ligacao { id: number; de: number; para: number; rotulo: string }

const COORD_MAX = 20_000;
const num = (v: unknown, nome: string): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > COORD_MAX) throw new BrainError("invalid", `${nome} inválido.`);
  return Math.round(n * 10) / 10;
};
const tipoDe = (v: unknown): Tipo => {
  const t = String(v ?? "").trim();
  if (!(TIPOS_NO as readonly string[]).includes(t)) throw new BrainError("invalid", `Tipo inválido. Use um destes: ${TIPOS_NO.join(", ")}.`);
  return t as Tipo;
};

export interface NoIn { id?: unknown; titulo?: unknown; notas?: unknown; tipo?: unknown; x?: unknown; y?: unknown; ligarA?: unknown; rotuloLigacao?: unknown }

/** Cria um nó (com ligação opcional a outro) ou atualiza só os campos enviados de um nó existente. */
export function salvarNo(brain: Brain, n: NoIn): number {
  const agora = brain.clock();
  if (n.id !== undefined && n.id !== null) {
    const id = Number(n.id);
    const atual = row<No>(brain.db, "select * from mapa_nos where id = ?", id);
    if (!atual) throw new BrainError("not_found", "Nó não encontrado.");
    const titulo = n.titulo !== undefined ? String(n.titulo).trim().slice(0, 80) : atual.titulo;
    if (!titulo) throw new BrainError("invalid", "O nó precisa de um título.");
    const notas = n.notas !== undefined ? String(n.notas).slice(0, 4000) : atual.notas;
    const tipo = n.tipo !== undefined ? tipoDe(n.tipo) : atual.tipo;
    const x = n.x !== undefined ? num(n.x, "x") : atual.x;
    const y = n.y !== undefined ? num(n.y, "y") : atual.y;
    run(brain.db, "update mapa_nos set titulo = ?, notas = ?, tipo = ?, x = ?, y = ?, atualizado_em = ? where id = ?", titulo, notas, tipo, x, y, agora, id);
    // Só vale auditar edição de conteúdo; arrastar o nó seria ruído.
    if (n.titulo !== undefined || n.notas !== undefined || n.tipo !== undefined) brain.audit("voce", "mapa_no_editado", titulo);
    return id;
  }
  const titulo = String(n.titulo ?? "").trim().slice(0, 80);
  if (!titulo) throw new BrainError("invalid", "O nó precisa de um título.");
  const total = row<{ c: number }>(brain.db, "select count(*) as c from mapa_nos")!.c;
  if (total >= 500) throw new BrainError("invalid", "O mapa chegou a 500 nós. Apague os que não usa mais.");
  run(brain.db, "insert into mapa_nos (titulo, notas, tipo, x, y, criado_em, atualizado_em) values (?, ?, ?, ?, ?, ?, ?)", titulo, String(n.notas ?? "").slice(0, 4000), n.tipo === undefined ? "ideia" : tipoDe(n.tipo), n.x === undefined ? 0 : num(n.x, "x"), n.y === undefined ? 0 : num(n.y, "y"), agora, agora);
  const id = row<{ id: number }>(brain.db, "select max(id) as id from mapa_nos")!.id;
  brain.audit("voce", "mapa_no_criado", titulo);
  if (n.ligarA !== undefined && n.ligarA !== null && n.ligarA !== "") salvarLigacao(brain, { de: Number(n.ligarA), para: id, rotulo: n.rotuloLigacao });
  return id;
}

export function removerNo(brain: Brain, id: number): void {
  const n = row<{ titulo: string }>(brain.db, "select titulo from mapa_nos where id = ?", id);
  if (!n) throw new BrainError("not_found", "Nó não encontrado.");
  run(brain.db, "delete from mapa_ligacoes where de = ? or para = ?", id, id);
  run(brain.db, "delete from mapa_nos where id = ?", id);
  brain.audit("voce", "mapa_no_removido", n.titulo);
}

export interface LigacaoIn { id?: unknown; de?: unknown; para?: unknown; rotulo?: unknown }

/** Liga dois nós (sem repetir nem ligar o nó a ele mesmo) ou muda só o rótulo de uma ligação existente. */
export function salvarLigacao(brain: Brain, l: LigacaoIn): number {
  const rotulo = String(l.rotulo ?? "").trim().slice(0, 60);
  if (l.id !== undefined && l.id !== null) {
    const id = Number(l.id);
    if (!row(brain.db, "select id from mapa_ligacoes where id = ?", id)) throw new BrainError("not_found", "Ligação não encontrada.");
    run(brain.db, "update mapa_ligacoes set rotulo = ? where id = ?", rotulo, id);
    return id;
  }
  const de = Number(l.de), para = Number(l.para);
  if (!Number.isInteger(de) || !Number.isInteger(para)) throw new BrainError("invalid", "Escolha os dois pontos da ligação.");
  if (de === para) throw new BrainError("invalid", "Um ponto não se liga a ele mesmo.");
  if (!row(brain.db, "select id from mapa_nos where id = ?", de) || !row(brain.db, "select id from mapa_nos where id = ?", para)) throw new BrainError("not_found", "Nó não encontrado.");
  const ja = row<{ id: number }>(brain.db, "select id from mapa_ligacoes where (de = ? and para = ?) or (de = ? and para = ?)", de, para, para, de);
  if (ja) {
    if (rotulo) run(brain.db, "update mapa_ligacoes set rotulo = ? where id = ?", rotulo, ja.id);
    return ja.id;
  }
  run(brain.db, "insert into mapa_ligacoes (de, para, rotulo) values (?, ?, ?)", de, para, rotulo);
  return row<{ id: number }>(brain.db, "select max(id) as id from mapa_ligacoes")!.id;
}

/** Salva várias posições de uma vez (usado ao reorganizar o mapa). */
export function salvarPosicoes(brain: Brain, lista: unknown): number {
  if (!Array.isArray(lista) || lista.length > 600) throw new BrainError("invalid", "Lista de posições inválida.");
  let n = 0;
  for (const p of lista as Array<{ id?: unknown; x?: unknown; y?: unknown }>) {
    const id = Number(p.id);
    if (!Number.isInteger(id) || !row(brain.db, "select id from mapa_nos where id = ?", id)) continue;
    run(brain.db, "update mapa_nos set x = ?, y = ? where id = ?", num(p.x, "x"), num(p.y, "y"), id);
    n++;
  }
  brain.audit("voce", "mapa_reorganizado", `${n} pontos`);
  return n;
}

export function removerLigacao(brain: Brain, id: number): void {
  if (!row(brain.db, "select id from mapa_ligacoes where id = ?", id)) throw new BrainError("not_found", "Ligação não encontrada.");
  run(brain.db, "delete from mapa_ligacoes where id = ?", id);
}

export function mapaPainel(brain: Brain) {
  semear(brain);
  return {
    tipos: TIPOS_NO,
    nos: rows<No>(brain.db, "select id, titulo, notas, tipo, x, y, atualizado_em from mapa_nos order by id"),
    ligacoes: rows<Ligacao>(brain.db, "select id, de, para, rotulo from mapa_ligacoes order by id"),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Semente: o que o Felipe contou das quatro verticais em 02/12/2026. Roda uma vez; depois o mapa é dele.
// ---------------------------------------------------------------------------------------------------------------

const polar = (graus: number, raio: number, cx = 0, cy = 0) => ({ x: Math.round(cx + raio * Math.cos((graus * Math.PI) / 180)), y: Math.round(cy + raio * Math.sin((graus * Math.PI) / 180)) });

interface Semente { k: string; t: string; tipo: Tipo; n?: string; pai?: string; rot?: string; leque?: [number, number] }

function semear(brain: Brain): void {
  const feito = row<{ valor: string }>(brain.db, "select valor from fin_config where chave = 'mapa_semeado'");
  if (feito) return;
  run(brain.db, "insert into fin_config (chave, valor) values ('mapa_semeado', ?) on conflict(chave) do nothing", String(brain.clock()));
  if (row<{ c: number }>(brain.db, "select count(*) as c from mapa_nos")!.c > 0) return;

  const V = { aut: 225, cli: 315, emp: 45, pac: 135 };
  const nos: Semente[] = [
    { k: "syn", t: "Synapsa", tipo: "empresa", n: "Plataforma com IA para psicólogos. Quatro verticais: autônomos, clínicas, empresas e pacientes. Cada vertical atende um público diferente, e a de pacientes (Synapsa Care) vira canal de aquisição para as outras." },

    { k: "aut", t: "Synapsa Autônomos", tipo: "vertical", pai: "syn", n: "Plataforma de gestão do consultório para o psicólogo autônomo. Hoje é a vertical com mais clientes.\nPrioridade: captação de pacientes, que é a maior demanda dos autônomos." },
    { k: "aut-clientes", t: "7 clientes autônomos", tipo: "cliente", pai: "aut", n: "7 assinaturas ativas de R$ 49/mês no Brain (conferido em 02/12/2026: 3 via Pix e 4 via Stripe)." },
    { k: "aut-plat", t: "Plataforma do autônomo", tipo: "produto", pai: "aut", n: "Gestão do consultório: escalas clínicas, lembretes de WhatsApp, toda a parte operacional, recursos entre sessões e, principalmente, recursos de gestão." },
    { k: "aut-lyra", t: "Lyra (IA)", tipo: "produto", pai: "aut-plat", rot: "faz parte", n: "A IA da Synapsa. Estudos de caso e uso de inteligência artificial pelo psicólogo." },
    { k: "aut-free", t: "Freemium", tipo: "estrategia", pai: "aut", n: "Estratégia atual: dar acesso grátis no começo para a pessoa usar a plataforma, ver valor e depois assinar." },
    { k: "aut-plano", t: "Plano R$ 49/mês", tipo: "estrategia", pai: "aut", n: "Mensalidade atual: R$ 49/mês.\nFalta 1 cliente para fechar o bloco de 10 (a confirmar). Depois do bloco, o plano passa a R$ 79/mês." },
    { k: "aut-capt", t: "Captação de pacientes", tipo: "desafio", pai: "aut", n: "Maior demanda dos autônomos e o ponto a melhorar. Frentes: faculdades, diretório de psicólogos e novos modelos em estudo." },
    { k: "aut-dir", t: "Diretório de psicólogos", tipo: "canal", pai: "aut-capt", rot: "ajuda a resolver", n: "Diretório onde o paciente encontra o psicólogo. Recebe os alunos que vêm das faculdades parceiras." },
    { k: "aut-fac", t: "Faculdades parceiras", tipo: "parceria", pai: "aut-dir", rot: "traz pacientes", n: "Parcerias para trazer alunos como pacientes para os psicólogos do diretório." },
    { k: "unisinos", t: "Unisinos", tipo: "parceria", pai: "aut-fac", n: "Parceria encaminhada." },
    { k: "ufpel", t: "UFPel (Pelotas)", tipo: "parceria", pai: "aut-fac", n: "Parceria encaminhada." },

    { k: "cli", t: "Synapsa Clínicas", tipo: "vertical", pai: "syn", n: "Produto validado, ainda muito inicial. Triagem, repasses, financeiro e agendamento funcionando. Em evolução, com muito interesse de clínicas no agente de WhatsApp." },
    { k: "cli-clientes", t: "2 clínicas", tipo: "cliente", pai: "cli", n: "2 clínicas assinantes hoje (Antera e Clínica da Jessica, conferido no Brain em 02/12/2026)." },
    { k: "cli-base", t: "Produto validado e inicial", tipo: "produto", pai: "cli", n: "Funcionando: triagem, repasses, financeiro e agendamento. Está sendo melhorado." },
    { k: "cli-lembr", t: "Lembretes de WhatsApp", tipo: "produto", pai: "cli-base", rot: "em desenvolvimento", n: "Em construção para a vertical de clínicas." },
    { k: "cli-google", t: "Google Calendar e Meet", tipo: "produto", pai: "cli-base", rot: "integra com", n: "Integração com Google Calendar e Google Meet. A integração com o Google já existe e está sendo ampliada para as clínicas." },
    { k: "cli-agente", t: "Agente de WhatsApp", tipo: "produto", pai: "cli", rot: "vendido junto", n: "Agente da clínica no WhatsApp: agenda e já lança direto no sistema da Synapsa. Vendido dentro do plano Clínica. Muito interesse das clínicas neste formato." },
    { k: "cli-outb", t: "Outbound via Instinct", tipo: "canal", pai: "cli", rot: "prospecção", n: "Única estratégia de captação de clínicas hoje: outbound pelo Instinct, sem outro canal." },
    { k: "cli-cdh", t: "CDH", tipo: "cliente", pai: "cli-outb", rot: "lead em negociação", n: "Proposta enviada. Assinatura em encaminhamento. Está como prospecção no Instinct." },

    { k: "emp", t: "Synapsa Empresas", tipo: "vertical", pai: "syn", n: "Oferecer às empresas o serviço psicológico dos psicólogos da Synapsa, ligado à NR-1. A expectativa é começar em 2027, com alta expectativa de dar certo." },
    { k: "emp-nr1", t: "NR-1", tipo: "estrategia", pai: "emp", rot: "gatilho de mercado", n: "A norma é o gancho para a empresa contratar atendimento psicológico para os colaboradores." },
    { k: "emp-serv", t: "Atendimento psicológico", tipo: "produto", pai: "emp", n: "Psicólogos da Synapsa atendendo colaboradores das empresas clientes." },
    { k: "emp-m1", t: "Plano com X atendimentos/mês", tipo: "ideia", pai: "emp-serv", rot: "modelo 1", n: "A empresa paga um plano com um número fixo de atendimentos por mês para os colaboradores. Em investigação." },
    { k: "emp-m2", t: "% sobre a transação", tipo: "ideia", pai: "emp-serv", rot: "modelo 2", n: "A Synapsa ganha uma porcentagem sobre o valor das sessões. Em investigação." },
    { k: "emp-meta", t: "Início em 2027", tipo: "meta", pai: "emp", n: "Começar o modelo de negócio para empresas no ano que vem." },

    { k: "pac", t: "Synapsa Pacientes", tipo: "vertical", pai: "syn", n: "Vertical do paciente final, entregue pelo app Synapsa Care." },
    { k: "care", t: "Synapsa Care", tipo: "produto", pai: "pac", n: "App para o paciente cuidar da saúde mental: sono, foco e desenvolvimento emocional, além de achar psicólogos da Synapsa, ver o perfil e agendar uma sessão." },
    { k: "care-ages", t: "AGES (PUCRS)", tipo: "parceria", pai: "care", rot: "produzido com", n: "Programa da PUCRS que vai produzir o app. Começa em março de 2027." },
    { k: "care-bem", t: "Sono, foco e emocional", tipo: "produto", pai: "care", n: "Recursos de cuidado com a saúde mental: sono, foco e desenvolvimento emocional." },
    { k: "care-agenda", t: "Achar e agendar psicólogo", tipo: "produto", pai: "care", n: "O paciente vê o profissional da Synapsa e agenda a sessão. Conecta paciente e psicólogo." },
    { k: "care-canal", t: "Canal de aquisição", tipo: "canal", pai: "care", rot: "no futuro", n: "No futuro o Care vira canal para trazer pacientes aos psicólogos da Synapsa, resolvendo a captação dos autônomos." },

    { k: "suassuna", t: "Instituto Suassuna", tipo: "parceria", pai: "syn", n: "O Instituto analisa a proposta de R$ 20 mil para o Danilo ser sócio da Synapsa.\nMissão: participar do primeiro programa deles, uma carreta de saúde em que os psicólogos atendem usando a infraestrutura da Synapsa." },
    { k: "thrive", t: "Thrive", tipo: "parceria", pai: "aut", rot: "venda casada", n: "App de saúde mental. Piloto começando em 2027: vender o app da Thrive junto com a plataforma de gestão da Synapsa ao psicólogo, numa oferta maior. Parceria em encaminhamento." },
  ];

  // Posição: verticais em volta do centro; filhos em leque para fora do pai.
  const pos = new Map<string, { x: number; y: number; ang: number }>();
  const filhos = new Map<string, Semente[]>();
  for (const s of nos) if (s.pai) filhos.set(s.pai, [...(filhos.get(s.pai) ?? []), s]);
  pos.set("syn", { x: 0, y: 0, ang: 0 });
  const verticais: Record<string, number> = { aut: V.aut, cli: V.cli, emp: V.emp, pac: V.pac };
  for (const [k, ang] of Object.entries(verticais)) pos.set(k, { ...polar(ang, 330), ang });
  pos.set("suassuna", { ...polar(270, 700), ang: 270 });
  pos.set("thrive", { ...polar(180, 700), ang: 180 });
  const espalhar = (pai: string, raio: number, abertura: number) => {
    const p = pos.get(pai)!;
    const fs = (filhos.get(pai) ?? []).filter((f) => !pos.has(f.k));
    fs.forEach((f, i) => {
      const ang = fs.length === 1 ? p.ang : p.ang - abertura + (2 * abertura * i) / (fs.length - 1);
      pos.set(f.k, { ...polar(ang, raio, p.x, p.y), ang });
    });
  };
  for (const k of Object.keys(verticais)) espalhar(k, 290, 75);
  for (const s of nos) if (pos.has(s.k) && filhos.has(s.k) && !(s.k in verticais) && s.k !== "syn") espalhar(s.k, 200, 45);

  const ids = new Map<string, number>();
  const agora = brain.clock();
  for (const s of nos) {
    const p = pos.get(s.k) ?? { x: 0, y: 0 };
    run(brain.db, "insert into mapa_nos (titulo, notas, tipo, x, y, criado_em, atualizado_em) values (?, ?, ?, ?, ?, ?, ?)", s.t, s.n ?? "", s.tipo, p.x, p.y, agora, agora);
    ids.set(s.k, row<{ id: number }>(brain.db, "select max(id) as id from mapa_nos")!.id);
  }
  const lig = (a: string, b: string, rot = "") => run(brain.db, "insert into mapa_ligacoes (de, para, rotulo) values (?, ?, ?)", ids.get(a)!, ids.get(b)!, rot);
  for (const s of nos) if (s.pai) lig(s.pai, s.k, s.rot ?? "");
  // Ligações que cruzam verticais: é aqui que o mapa mostra como as peças se encaixam.
  lig("care", "emp", "entra na vertical de empresas");
  lig("care-canal", "aut-capt", "resolve");
  lig("care-agenda", "aut-dir", "usa o diretório");
  lig("suassuna", "aut-plat", "psicólogos usam a infraestrutura");
  lig("thrive", "care", "app de saúde mental parceiro");
  lig("cli-agente", "cli-lembr", "usa os lembretes");
  brain.audit("voce", "mapa_semeado", `${nos.length} nós`);
}
