// Clientes de teste do Stripe (os próprios sócios testando a cobrança). Não são receita nem MRR, então saem da sincronização,
// do MRR e da DRE. Reconhecidos pelo nome do cliente, sem acento e sem diferença entre maiúscula e minúscula.
import { BrainError } from "./brain";
import { row, rows, run, type Db } from "./sql";

const CHAVE = "stripe_teste_nomes";
export const normalizaNome = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function nomesTeste(db: Db): string[] {
  const v = row<{ valor: string }>(db, "select valor from fin_config where chave = ?", CHAVE)?.valor ?? "";
  return v.split("|").map((x) => x.trim()).filter(Boolean);
}

export const ehTeste = (db: Db, nome: string | null | undefined): boolean => {
  const n = normalizaNome(nome ?? "");
  return n !== "" && nomesTeste(db).some((t) => normalizaNome(t) === n);
};

/** Salva a lista e apaga na hora o que já foi sincronizado desses clientes (assinaturas e faturas do Stripe). */
export function definirTeste(db: Db, nomes: unknown): { removidasAssinaturas: number; removidasFaturas: number; nomes: string[] } {
  if (!Array.isArray(nomes)) throw new BrainError("invalid", "nomes precisa ser uma lista.");
  const lista = [...new Set(nomes.map((x) => String(x).replace(/\|/g, " ").trim()).filter(Boolean))].slice(0, 50);
  if (!lista.length) run(db, "delete from fin_config where chave = ?", CHAVE);
  else run(db, "insert into fin_config (chave, valor) values (?, ?) on conflict(chave) do update set valor = excluded.valor", CHAVE, lista.join("|"));
  const alvo = new Set(lista.map(normalizaNome));
  let a = 0, f = 0;
  const subs = rows<any>(db, "select external_id, label from subscriptions where source = 'stripe'");
  for (const s of subs) if (alvo.has(normalizaNome(s.label ?? ""))) { run(db, "delete from subscriptions where source = 'stripe' and external_id = ?", s.external_id); a++; }
  const fat = rows<any>(db, "select id, nome from fin_stripe_fatura");
  for (const x of fat) if (alvo.has(normalizaNome(x.nome))) { run(db, "delete from fin_stripe_fatura where id = ?", x.id); f++; }
  return { removidasAssinaturas: a, removidasFaturas: f, nomes: lista };
}
