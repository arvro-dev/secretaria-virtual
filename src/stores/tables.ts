import { createMemo, createStore } from "solid-js";

import { ID, type Row, dados } from "~/lib/api";
import { type Op, applyQueue, queue, subscribe } from "~/lib/pending";

// Fora de qualquer componente: uma única instância para o app todo.
//
// As telas veem uma lista só: a última tabela recebida do servidor com a fila
// de alterações feitas fora do ar aplicada por cima. Se o servidor está fora,
// nada falha nem muda para elas.

// Última tabela recebida do servidor, por table ("PASTA/NOME"). Só em memória.
const [tables, setTables] = createStore<Record<string, Row[]>>({});

// Tabelas de cada pasta, pela última lista do servidor ("PASTA" -> ["NOME"]).
const [folders, setFolders] = createStore<Record<string, string[]>>({});

// Cópia reativa da fila (que fica no localStorage).
const [state, setState] = createStore<{ queue: Op[] }>({ queue: [] });

// A fila mudou: atualiza a cópia e, das tabelas que saíram da fila (já
// enviadas), busca a versão do servidor, com os IDs de verdade.
function syncQueue() {
  const before = new Set(state.queue.map((o) => o.table));
  const now = queue.all();
  setState((draft) => {
    draft.queue = now;
  });
  for (const table of before)
    if (!now.some((o) => o.table === table))
      actions.load(table).catch(() => {});
}

if (typeof window !== "undefined") {
  syncQueue();
  subscribe(syncQueue);
  window.addEventListener("storage", syncQueue); // outra aba mudou a fila
}

const hasId = (row: Row, id: number) => row[ID] === String(id);

// Aplica na cópia local o que foi direto ao servidor (ele não devolve a tabela).
function changeTable(table: string, change: (rows: Row[]) => Row[]) {
  setTables((draft) => {
    draft[table] = change(draft[table] ?? []);
  });
}

// "PASTA/NOME" -> ["PASTA", "NOME"]
const split = (table: string) => {
  const i = table.lastIndexOf("/");
  return [table.slice(0, i), table.slice(i + 1)];
};

// Leitura das tabelas com a fila (ops) aplicada.
function makeView(ops: () => Op[]) {
  return {
    /** Nomes das tabelas da pasta, com as recebidas e as criadas aqui (direto ou na fila). */
    tables(folder: string): string[] {
      const names = new Set(folders[folder] ?? []);
      for (const t of [...Object.keys(tables), ...ops().map((o) => o.table)]) {
        const [f, name] = split(t);
        if (f === folder) names.add(name);
      }
      return [...names];
    },

    /** Linhas da tabela, com as alterações ainda na fila. */
    rows(table: string): Row[] {
      return applyQueue(ops(), table, tables[table] ?? []);
    },
  };
}

const view = makeView(() => state.queue);

// Erros: só ApiError (recusa do servidor). Fora do ar, nada falha.
const actions = {
  /** Busca a tabela no servidor. Fora do ar, fica a última recebida. */
  /** Devolve as linhas recebidas ([] fora do ar). */
  async load(table: string) {
    const rows = await dados.list(table);
    if (rows)
      setTables((draft) => {
        draft[table] = rows;
      });
    return rows ?? [];
  },

  /** Busca no servidor os nomes das tabelas da pasta. Fora do ar, fica a última lista. */
  async loadTables(folder: string) {
    const names = await dados.tables(folder);
    if (names)
      setFolders((draft) => {
        draft[folder] = names;
      });
    // O store so mostra a lista nova depois do flush: devolve a recebida.
    return names ?? view.tables(folder);
  },

  /** Insere e devolve o ID (negativo e provisório, se ficou na fila). */
  async insert(table: string, row: Row) {
    const id = await dados.create(table, row);
    if (id > 0)
      changeTable(table, (rows) => [...rows, { ...row, [ID]: String(id) }]);
    return id;
  },

  async update(table: string, id: number, row: Row) {
    if (await dados.update(table, id, row))
      changeTable(table, (rows) =>
        rows.map((r) => (hasId(r, id) ? { ...row, [ID]: r[ID] } : r)),
      );
  },

  async remove(table: string, id: number) {
    if (await dados.remove(table, id))
      changeTable(table, (rows) => rows.filter((r) => !hasId(r, id)));
  },
};

export function useTables() {
  // A fila só existe no navegador, e as páginas vêm pré-renderizadas sem ela:
  // se ela aparecesse já na hidratação, o HTML não bateria e a lista ficaria
  // fora da tela. Com ssrSource "client", a tela a vê só depois de hidratar.
  const ops = createMemo(() => state.queue, {
    ssrSource: "client",
    loadingValue: [],
  });
  return [makeView(ops), actions] as const;
}
