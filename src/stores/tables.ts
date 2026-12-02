import { createStore } from "solid-js";

import { ID, type Row, dados } from "~/lib/api";
import { type Pending, pending, subscribe } from "~/lib/pending";

// Fora de qualquer componente: uma única instância para o app todo.
//
// Linhas do servidor e linhas pendentes ficam separadas: o ID de um pendente é
// provisório e pode coincidir com um ID do servidor.

// Última tabela recebida do servidor, por table ("PASTA/NOME"). Só em memória.
const [tables, setTables] = createStore<Record<string, Row[]>>({});

// Cópia reativa da lista de pendentes (que fica no localStorage).
const [state, setState] = createStore<{ pending: Pending }>({ pending: {} });

function syncPending() {
  setState((draft) => {
    draft.pending = pending.all();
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
function changeTable(table: string, change: (rows: Row[]) => Row[]) {
  setTables((draft) => {
    draft[table] = change(draft[table] ?? []);
  });
}

const view = {
  /** Linhas do servidor (a última tabela recebida). */
  rows(table: string): Row[] {
    return tables[table] ?? [];
  },

  /** Linhas pendentes, com ID provisório. */
  pending(table: string): Row[] {
    return state.pending[table] ?? [];
  },
};

// Erros: OfflineError (servidor fora) e ApiError (recusa do servidor).
const actions = {
  /** Busca a tabela no servidor. Fora do ar, fica a última recebida. */
  async load(table: string) {
    const rows = await dados.list(table);
    if (rows) {
      setTables((draft) => {
        draft[table] = rows;
      });
    }
  },

  /** Insere; fora do ar, a linha fica pendente. */
  async insert(table: string, row: Row) {
    const { id, where } = await dados.create(table, row);
    if (where === "server")
      changeTable(table, (rows) => [...rows, { ...row, [ID]: String(id) }]);
  },

  async update(table: string, id: number, row: Row) {
    await dados.update(table, id, row);
    changeTable(table, (rows) =>
      rows.map((r) => (hasId(r, id) ? { ...row, [ID]: r[ID] } : r)),
    );
  },

  async remove(table: string, id: number) {
    await dados.remove(table, id);
    changeTable(table, (rows) => rows.filter((r) => !hasId(r, id)));
  },

  async removeAll(table: string) {
    await dados.removeAll(table);
    setTables((draft) => {
      delete draft[table];
    });
  },

  /** Edita uma linha pendente (pelo ID provisório). */
  updatePending(table: string, id: number, row: Row) {
    pending.update(table, id, row);
  },

  /** Apaga uma linha pendente (pelo ID provisório). */
  removePending(table: string, id: number) {
    pending.remove(table, id);
  },
};

export function useTables() {
  return [view, actions] as const;
}
