import { createStore } from "solid-js";

import { type Row, dados } from "~/lib/api";
import {
  type Pending,
  type PendingError,
  pending,
  sameRow,
  subscribe,
} from "~/lib/pending";

// Fora de qualquer componente: uma única instância para o app todo.

// Última tabela recebida do servidor, por src ("PASTA/NOME"). Só em memória.
const [tables, setTables] = createStore<Record<string, Row[]>>({});

// Cópia reativa da lista de pendentes (que fica no localStorage).
const [state, setState] = createStore<{
  pending: Pending;
  errors: PendingError[];
}>({ pending: {}, errors: [] });

function syncPending() {
  setState((draft) => {
    draft.pending = pending.all();
    draft.errors = pending.errors();
  });
}

if (typeof window !== "undefined") {
  syncPending();
  subscribe(syncPending);
  // Outra aba mudou a lista.
  window.addEventListener("storage", syncPending);
}

// Aplica na cópia local o que o servidor gravou (ele não devolve a tabela).
function changeTable(src: string, change: (rows: Row[]) => void) {
  setTables((draft) => {
    change((draft[src] ??= []));
  });
}

const view = {
  /** Linhas da tabela: as do servidor e, depois, as pendentes. */
  rows(src: string): Row[] {
    return [...(tables[src] ?? []), ...(state.pending[src] ?? [])];
  },

  /** Só as linhas pendentes da tabela. */
  pending(src: string): Row[] {
    return state.pending[src] ?? [];
  },

  /** Linhas pendentes que o servidor recusou. */
  errors(): PendingError[] {
    return state.errors;
  },
};

// Erros: OfflineError (servidor fora, quando a linha não está pendente),
// ApiError (recusa do servidor) e DuplicateError (linha pendente repetida).
const actions = {
  /** Busca a tabela no servidor. Fora do ar, fica a última recebida. */
  async load(src: string) {
    const rows = await dados.list(src);
    if (rows) {
      setTables((draft) => {
        draft[src] = rows;
      });
    }
  },

  async insert(src: string, row: Row) {
    if ((await dados.create(src, row)) === "server")
      changeTable(src, (rows) => rows.push(row));
  },

  async update(src: string, oldRow: Row, newRow: Row) {
    if ((await dados.update(src, oldRow, newRow)) === "server")
      changeTable(src, (rows) => {
        const i = rows.findIndex((r) => sameRow(r, oldRow));
        if (i >= 0) rows[i] = newRow;
      });
  },

  async remove(src: string, row: Row) {
    if ((await dados.remove(src, row)) === "server")
      changeTable(src, (rows) => {
        const i = rows.findIndex((r) => sameRow(r, row));
        if (i >= 0) rows.splice(i, 1);
      });
  },

  async removeAll(src: string) {
    await dados.removeAll(src);
    setTables((draft) => {
      delete draft[src];
    });
  },
};

export function useTables() {
  return [view, actions] as const;
}
