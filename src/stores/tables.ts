import { createStore } from "solid-js";

import { type Row, dados } from "~/lib/api";
import {
  ID,
  type Pending,
  type PendingError,
  pending,
  subscribe,
} from "~/lib/pending";

// Fora de qualquer componente: uma única instância para o app todo.
//
// Linhas do servidor e linhas pendentes ficam separadas: o ID de um pendente é
// provisório e pode coincidir com um ID do servidor.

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

const hasId = (row: Row, id: number) => row[ID] === String(id);

// Aplica na cópia local o que o servidor gravou (ele não devolve a tabela).
function changeTable(src: string, change: (rows: Row[]) => Row[]) {
  setTables((draft) => {
    draft[src] = change(draft[src] ?? []);
  });
}

const view = {
  /** Linhas do servidor (a última tabela recebida). */
  rows(src: string): Row[] {
    return tables[src] ?? [];
  },

  /** Linhas pendentes, com ID provisório. */
  pending(src: string): Row[] {
    return state.pending[src] ?? [];
  },

  /** Linhas pendentes que o servidor recusou. */
  errors(): PendingError[] {
    return state.errors;
  },
};

// Erros: OfflineError (servidor fora) e ApiError (recusa do servidor).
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

  /** Insere; fora do ar, a linha fica pendente. */
  async insert(src: string, row: Row) {
    const { id, where } = await dados.create(src, row);
    if (where === "server")
      changeTable(src, (rows) => [...rows, { ...row, [ID]: String(id) }]);
  },

  async update(src: string, id: number, row: Row) {
    await dados.update(src, id, row);
    changeTable(src, (rows) =>
      rows.map((r) => (hasId(r, id) ? { ...row, [ID]: r[ID] } : r)),
    );
  },

  async remove(src: string, id: number) {
    await dados.remove(src, id);
    changeTable(src, (rows) => rows.filter((r) => !hasId(r, id)));
  },

  async removeAll(src: string) {
    await dados.removeAll(src);
    setTables((draft) => {
      delete draft[src];
    });
  },

  /** Edita uma linha pendente (pelo ID provisório). */
  updatePending(src: string, id: number, row: Row) {
    pending.update(src, id, row);
  },

  /** Apaga uma linha pendente (pelo ID provisório). */
  removePending(src: string, id: number) {
    pending.remove(src, id);
  },
};

export function useTables() {
  return [view, actions] as const;
}
