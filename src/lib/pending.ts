// Fila de alteracoes feitas com o componente nativo fora do ar. Fica no
// localStorage (sobrevive ao recarregar a pagina) e e enviada, em ordem,
// quando o servidor volta (api.ts, sendPending).
//
// Linha inserida fora do ar ganha um ID provisorio negativo (-1, -2...): o
// servidor nunca gera ID negativo, entao as linhas da fila e as do servidor
// convivem na mesma lista (applyQueue). Editar ou apagar uma linha provisoria
// muda a propria insercao na fila, entao nenhuma outra operacao depende do ID
// provisorio: ao enviar, o servidor da o ID de verdade e pronto.
//
// Toda funcao le e grava o localStorage na hora, sem copia em memoria: assim
// varias abas abertas enxergam sempre a mesma fila.
import { ID_KEY, type Row, withoutId } from "./db.ts";

export type Op =
  | { op: "insert"; table: string; id: number; row: Row }
  | { op: "update"; table: string; id: number; row: Row }
  | { op: "remove"; table: string; id: number };

const KEY = "secretaria-virtual.fila";
const COUNTER_KEY = "secretaria-virtual.fila.id";

function load(): Op[] {
  if (typeof localStorage === "undefined") return []; // pre-renderizacao no build
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") ?? [];
  } catch {
    return [];
  }
}

function save(ops: Op[]) {
  if (ops.length === 0) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(ops));
  for (const fn of listeners) fn();
}

// Avisos de mudanca (para o store atualizar a tela).
const listeners = new Set<() => void>();
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const isInsertOf = (o: Op, table: string, id: number) =>
  o.op === "insert" && o.table === table && o.id === id;

export const queue = {
  all(): Op[] {
    return load();
  },

  isEmpty(): boolean {
    return load().length === 0;
  },

  /** Insere na fila e devolve o ID provisorio (negativo, nunca se repete). */
  insert(table: string, row: Row): number {
    const id = (Number(localStorage.getItem(COUNTER_KEY)) || 0) - 1;
    localStorage.setItem(COUNTER_KEY, String(id));
    save([...load(), { op: "insert", table, id, row: withoutId(row) }]);
    return id;
  },

  update(table: string, id: number, row: Row) {
    const ops = load();
    const insert = ops.find((o) => isInsertOf(o, table, id)) as
      Extract<Op, { op: "insert" }> | undefined;
    if (insert)
      insert.row = withoutId(row); // linha provisoria: muda a insercao
    else ops.push({ op: "update", table, id, row: withoutId(row) });
    save(ops);
  },

  remove(table: string, id: number) {
    const ops = load();
    save(
      ops.some((o) => isInsertOf(o, table, id))
        ? ops.filter((o) => !isInsertOf(o, table, id)) // linha provisoria: some da fila
        : [...ops, { op: "remove", table, id }],
    );
  },

  /** Tira da fila a primeira operacao (ja enviada ou sem como enviar). */
  shift() {
    save(load().slice(1));
  },
};

/** As linhas da tabela com as operacoes da fila aplicadas, em ordem. */
export function applyQueue(ops: Op[], table: string, rows: Row[]): Row[] {
  const is = (r: Row, id: number) => r[ID_KEY] === String(id);
  for (const o of ops) {
    if (o.table !== table) continue;
    if (o.op === "insert")
      rows = [...rows, { [ID_KEY]: String(o.id), ...o.row }];
    if (o.op === "update")
      rows = rows.map((r) =>
        is(r, o.id) ? { [ID_KEY]: r[ID_KEY], ...o.row } : r,
      );
    if (o.op === "remove") rows = rows.filter((r) => !is(r, o.id));
  }
  return rows;
}
