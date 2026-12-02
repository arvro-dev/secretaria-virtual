import { createSignal, onSettled } from "solid-js";

import { appStyle } from "~/app";
import Button from "~/components/ui/Button";
import { SelectableList } from "~/components/ui/SelectableList";
import { showConfirm } from "~/components/ui/dialogs/EntryDialog";
import { ESCOLAS_TABLE_NAME } from "~/lib/db";
import { useTables } from "~/stores/tables";

import { showUnidadeForm } from "./UnidadeForm";
import { useWorkspace } from "~/stores/workspace";

const columns = { nome: "Nome", telefone: "Telefone" };

// Cadastro das escolas (unidades): a tabela ESCOLAS, usada tambem nos crachas.
export function UnidadesScreen() {
  const [_, setWorkspace] = useWorkspace();
  const [view, actions] = useTables();
  const [selected, setSelected] = createSignal<string[]>([]);

  onSettled(() => {
    actions.load(ESCOLAS_TABLE_NAME).catch(() => {}); // sem tabela: lista vazia
    setWorkspace("UNIDADES");
  });

  const list = () =>
    view
      .rows(ESCOLAS_TABLE_NAME)
      .map((r) => ({ id: r.id, nome: r.nome, telefone: r.telefone }));

  const create = () => showUnidadeForm();
  const edit = (id: string) =>
    showUnidadeForm(view.rows(ESCOLAS_TABLE_NAME).find((r) => r.id === id));

  const remove = () => {
    const ids = selected();
    if (!ids.length) return;
    showConfirm({
      title: "Excluir unidades",
      message: `Excluir ${ids.length} unidade(s)? Não dá para desfazer.`,
      confirmLabel: "Excluir",
      onConfirm: async () => {
        for (const id of ids)
          await actions.remove(ESCOLAS_TABLE_NAME, Number(id));
        setSelected([]);
      },
    });
  };

  return (
    <div class="h-full flex flex-col">
      <SelectableList
        class="min-h-0 flex-1"
        items={list()}
        columns={columns}
        selected={selected()}
        onSelectionChange={setSelected}
        actions={(item) => (
          <Button class="px-4" size="sm" onClick={() => edit(item.id)}>
            Editar
          </Button>
        )}
      />
      <div
        class={`flex gap-3 border-t p-4 ${appStyle.bgCol1} ${appStyle.textCol1} ${appStyle.borderCol1}`}
      >
        <Button class="ml-auto w-38" onClick={remove}>
          Excluir
        </Button>
        <Button class="w-38" onClick={create}>
          Novo
        </Button>
      </div>
    </div>
  );
}
