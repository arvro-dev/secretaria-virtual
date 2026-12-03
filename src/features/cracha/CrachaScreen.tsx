import { createSignal, onSettled } from "solid-js";

import { showConfirm } from "~/components/ui/dialogs/EntryDialog";
import {
  CRACHA_PASTA,
  CRACHA_TABLE_NAME,
  type CrachaTable,
  SALAS,
  parseSalaTurma,
} from "~/lib/db";
import { url } from "~/lib/url";
import { useTables } from "~/stores/tables";
import { useWorkspace } from "~/stores/workspace";

import { CrachaFooter } from "./CrachaFooter";
import { showCrachaForm } from "./CrachaForm";
import { type CrachaFilter, CrachaHeader } from "./CrachaHeader";
import { CrachaList, type CrachaListInfo } from "./CrachaList";

export function CrachaScreen() {
  const [_, setWorkspace] = useWorkspace();
  const [view, actions] = useTables();
  const [filter, setFilter] = createSignal<CrachaFilter>();
  const [selected, setSelected] = createSignal<string[]>([]);

  // Tabelas (uma por sala e turma) da sala escolhida, ou de todas, na ordem das salas.
  const tables = (): CrachaTable[] => {
    const f = filter();
    if (!f) return [];
    return view
      .tables(CRACHA_PASTA(f))
      .map((name) => parseSalaTurma(name))
      .filter((t) => t && (f.sala === "TODOS" || t.sala === f.sala))
      .map((t) => ({ ...f, ...t! }))
      .sort(
        (a, b) =>
          SALAS.indexOf(a.sala) - SALAS.indexOf(b.sala) ||
          a.turma.localeCompare(b.turma),
      );
  };

  const handleChange = (f: CrachaFilter) => {
    setFilter(f);
    setSelected([]);
    // Qualquer erro so deixa a lista vazia.
    actions
      .loadTables(CRACHA_PASTA(f))
      .then((names) =>
        names.forEach((n) =>
          actions.load(`${CRACHA_PASTA(f)}/${n}`).catch(() => {}),
        ),
      )
      .catch(() => {});
  };

  // Um item por linha; o id do item diz a tabela: "<posicao em tables()>:<id>".
  const list = (): CrachaListInfo[] =>
    tables().flatMap((t, i) =>
      view.rows(CRACHA_TABLE_NAME(t)).map((row) => ({
        id: `${i}:${row.id}`,
        nome: row.nome,
        sala: `${t.sala}-${t.turma}`,
      })),
    );

  // "<posicao>:<id>" -> tabela e id da linha.
  const target = (key: string) => {
    const [i, id] = key.split(":");
    return { table: tables()[Number(i)], id };
  };

  const create = () => {
    const f = filter()!;
    showCrachaForm({
      ...f,
      sala: f.sala === "TODOS" ? SALAS[0] : f.sala,
      turma: "A",
    });
  };

  const edit = (key: string) => {
    const { table, id } = target(key);
    showCrachaForm(
      table,
      view.rows(CRACHA_TABLE_NAME(table)).find((r) => r.id === id),
    );
  };

  const remove = () => {
    const items = selected().map(target);
    if (!items.length) return;
    showConfirm({
      title: "Excluir crachás",
      message: `Excluir ${items.length} crachá(s)? Não dá para desfazer.`,
      confirmLabel: "Excluir",
      onConfirm: async () => {
        for (const { table, id } of items)
          await actions.remove(CRACHA_TABLE_NAME(table), Number(id));
        setSelected([]);
      },
    });
  };

  // Abre a pagina de impressao numa aba nova: os selecionados, ou todos.
  // Link: table=t1;t2 e ids=ids de t1;ids de t2.
  const print = () => {
    const keys = selected().length ? selected() : list().map((c) => c.id);
    const groups = tables().map((t, i) => ({
      table: [t.ano, t.ume, t.tipo, t.sala, t.turma].join(","),
      ids: keys.filter((k) => k.startsWith(`${i}:`)).map((k) => target(k).id),
    }));
    const used = groups.filter((g) => g.ids.length);
    const query = new URLSearchParams({
      table: used.map((g) => g.table).join(";"),
      ids: used.map((g) => g.ids.join(",")).join(";"),
    });
    window.open(url(`/crachas/imprimir?${query}`), "_blank");
  };

  onSettled(() => {
    setWorkspace("CRACHÁS");
  });

  return (
    <div class="h-full flex flex-col">
      <CrachaHeader onChange={handleChange} />
      <CrachaList
        class="min-h-0 flex-1"
        list={list()}
        selected={selected()}
        onSelectionChange={setSelected}
        onEdit={edit}
      />
      <CrachaFooter onNew={create} onDelete={remove} onPrint={print} />
    </div>
  );
}
