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

export type Row = Record<string, string>;

export type Pending = Record<string, Row[]>;

/** Linha que o servidor recusou (400) ao ser enviada; continua pendente. */
export type PendingError = { src: string; id: number; message: string };

const KEY = "secretaria-virtual.pendentes";
const COUNTER_KEY = "secretaria-virtual.pendentes.id";

/** Nome da coluna do ID, sempre a primeira. */
export const ID = "id";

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

// Proximo ID provisorio. O contador fica no localStorage e so cresce.
function nextId(): number {
  const id = (Number(localStorage.getItem(COUNTER_KEY)) || 0) + 1;
  localStorage.setItem(COUNTER_KEY, String(id));
  return id;
}

const indexOf = (rows: Row[], id: number) =>
  rows.findIndex((r) => r[ID] === String(id));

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
function dropError(src: string, id: number) {
  errors = errors.filter((e) => !(e.src === src && e.id === id));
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

  errors(): PendingError[] {
    return errors;
  },

  hasError(src: string, id: number): boolean {
    return errors.some((e) => e.src === src && e.id === id);
  },

  /** Registra a recusa do servidor; a linha continua pendente. */
  setError(src: string, id: number, message: string) {
    errors = [...errors, { src, id, message }];
    notify();
  },

  /** Acrescenta a linha (sem o ID) e devolve o ID provisorio dela. */
  add(src: string, row: Row): number {
    const id = nextId();
    const all = load();
    (all[src] ??= []).push({ [ID]: String(id), ...withoutId(row) });
    save(all);
    return id;
  },

  /** Troca o conteudo da linha. false se o ID nao esta pendente. */
  update(src: string, id: number, row: Row): boolean {
    const all = load();
    const rows = all[src] ?? [];
    const i = indexOf(rows, id);
    if (i < 0) return false;
    rows[i] = { [ID]: String(id), ...withoutId(row) };
    dropError(src, id);
    save(all);
    return true;
  },

  /** Apaga a linha. false se o ID nao esta pendente. */
  remove(src: string, id: number): boolean {
    const all = load();
    const rows = all[src] ?? [];
    const i = indexOf(rows, id);
    if (i < 0) return false;
    rows.splice(i, 1);
    dropError(src, id);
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

/** A linha sem a coluna ID (o servidor recebe o ID fora da linha). */
export function withoutId(row: Row): Row {
  const { [ID]: _, ...rest } = row;
  return rest;
}
