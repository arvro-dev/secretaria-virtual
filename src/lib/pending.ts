// Linhas inseridas com o componente nativo fora do ar. Ficam no localStorage
// do navegador (sobrevivem ao recarregar a pagina) ate serem enviadas:
//
//   { "TRANSPORTE/CRACHA/LISTA DE ALUNOS": [{ "id": "1", "nome": "João Marcos", ... }, ...] }
//
// O ID de um pendente e provisorio: um contador do navegador (1, 2, 3...),
// que nunca se repete e nao tem relacao com o ID do servidor. Por isso os
// pendentes ficam sempre a parte das linhas do servidor. Ao enviar, o
// servidor da o ID de verdade.
//
// Toda funcao le e grava o localStorage na hora, sem copia em memoria: assim
// varias abas abertas enxergam sempre a mesma lista. So guarda: quem envia ao
// servidor e o api.ts (sendPending).
import { ID_KEY, type Row, withoutId } from "./db.ts";

export type Pending = Record<string, Row[]>;

const KEY = "secretaria-virtual.pendentes";
const COUNTER_KEY = "secretaria-virtual.pendentes.id";

function load(): Pending {
  if (typeof localStorage === "undefined") return {}; // pre-renderizacao no build
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function save(pending: Pending) {
  for (const table of Object.keys(pending))
    if (pending[table].length === 0) delete pending[table];

  if (Object.keys(pending).length === 0) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(pending));
  notify();
}

// Proximo ID provisorio. O contador fica no localStorage e so cresce.
function nextId(): number {
  const id = (Number(localStorage.getItem(COUNTER_KEY)) || 0) + 1;
  localStorage.setItem(COUNTER_KEY, String(id));
  return id;
}

const indexOf = (rows: Row[], id: number) =>
  rows.findIndex((r) => r[ID_KEY] === String(id));

// Avisos de mudanca (para o store atualizar a tela).
const listeners = new Set<() => void>();
function notify() {
  for (const fn of listeners) fn();
}
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const pending = {
  all(): Pending {
    return load();
  },

  list(table: string): Row[] {
    return load()[table] ?? [];
  },

  isEmpty(): boolean {
    return Object.keys(load()).length === 0;
  },

  /** Acrescenta a linha (sem o ID) e devolve o ID provisorio dela. */
  add(table: string, row: Row): number {
    const id = nextId();
    const all = load();
    (all[table] ??= []).push({ [ID_KEY]: String(id), ...withoutId(row) });
    save(all);
    return id;
  },

  /** Troca o conteudo da linha. false se o ID nao esta pendente. */
  update(table: string, id: number, row: Row): boolean {
    const all = load();
    const rows = all[table] ?? [];
    const i = indexOf(rows, id);
    if (i < 0) return false;
    rows[i] = { [ID_KEY]: String(id), ...withoutId(row) };
    save(all);
    return true;
  },

  /** Apaga a linha. false se o ID nao esta pendente. */
  remove(table: string, id: number): boolean {
    const all = load();
    const rows = all[table] ?? [];
    const i = indexOf(rows, id);
    if (i < 0) return false;
    rows.splice(i, 1);
    save(all);
    return true;
  },

  /** Apaga todas as linhas pendentes da tabela. */
  clear(table: string) {
    const all = load();
    delete all[table];
    save(all);
  },
};
