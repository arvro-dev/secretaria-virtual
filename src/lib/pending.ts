// Linhas inseridas com o componente nativo fora do ar. Ficam no localStorage
// do navegador (sobrevivem ao recarregar a pagina) ate serem enviadas:
//
//   { "TRANSPORTE/CRACHA/LISTA DE ALUNOS": [{ "nome": "João Marcos", ... }, ...] }
//
// Toda funcao le e grava o localStorage na hora, sem copia em memoria: assim
// varias abas abertas enxergam sempre a mesma lista.
//
// So guarda: quem envia ao servidor e o api.ts (sendPending).

export type Row = Record<string, string>;

export type Pending = Record<string, Row[]>;

/** Linha que o servidor recusou (400) ao ser enviada; continua pendente. */
export type PendingError = { src: string; row: Row; message: string };

const KEY = "secretaria-virtual.pendentes";

/** Mesma comparacao do nat_comp: mesmas colunas, ignorando espacos nas pontas. */
export function sameRow(a: Row, b: Row): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => k in b && a[k].trim() === b[k].trim())
  );
}

function load(): Pending {
  if (typeof localStorage === "undefined") return {}; // pre-renderizacao no build
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function save(pending: Pending) {
  for (const src of Object.keys(pending))
    if (pending[src].length === 0) delete pending[src];

  if (Object.keys(pending).length === 0) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(pending));
  notify();
}

// Avisos de mudanca (para o store atualizar a tela).
const listeners = new Set<() => void>();
function notify() {
  for (const fn of listeners) fn();
}
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Recusas do servidor, so em memoria: ao recarregar a pagina, tenta de novo.
let errors: PendingError[] = [];
function dropError(src: string, row: Row) {
  errors = errors.filter((e) => !(e.src === src && sameRow(e.row, row)));
}

export const pending = {
  all(): Pending {
    return load();
  },

  list(src: string): Row[] {
    return load()[src] ?? [];
  },

  isEmpty(): boolean {
    return Object.keys(load()).length === 0;
  },

  has(src: string, row: Row): boolean {
    return pending.list(src).some((r) => sameRow(r, row));
  },

  errors(): PendingError[] {
    return errors;
  },

  hasError(src: string, row: Row): boolean {
    return errors.some((e) => e.src === src && sameRow(e.row, row));
  },

  /** Registra a recusa do servidor; a linha continua pendente. */
  setError(src: string, row: Row, message: string) {
    errors = [...errors, { src, row, message }];
    notify();
  },

  /** Acrescenta a linha. false se ja existe uma igual. */
  add(src: string, row: Row): boolean {
    const all = load();
    const rows = (all[src] ??= []);
    if (rows.some((r) => sameRow(r, row))) return false;
    rows.push(row);
    save(all);
    return true;
  },

  /** Troca old por row. false se old nao esta pendente ou row ja existe. */
  update(src: string, old: Row, row: Row): boolean {
    const all = load();
    const rows = all[src] ?? [];
    const i = rows.findIndex((r) => sameRow(r, old));
    if (i < 0) return false;
    if (!sameRow(old, row) && rows.some((r) => sameRow(r, row))) return false;
    rows[i] = row;
    dropError(src, old);
    save(all);
    return true;
  },

  /** Apaga a linha. false se nao esta pendente. */
  remove(src: string, row: Row): boolean {
    const all = load();
    const rows = all[src] ?? [];
    const i = rows.findIndex((r) => sameRow(r, row));
    if (i < 0) return false;
    rows.splice(i, 1);
    dropError(src, row);
    save(all);
    return true;
  },

  /** Apaga todas as linhas pendentes da tabela. */
  clear(src: string) {
    const all = load();
    delete all[src];
    errors = errors.filter((e) => e.src !== src);
    save(all);
  },
};
