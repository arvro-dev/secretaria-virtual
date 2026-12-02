import { createStore, snapshot } from "solid-js";

import { Input } from "~/components/ui/controls/Input";
import { EntryDialog } from "~/components/ui/dialogs/EntryDialog";
import { Field } from "~/components/ui/forms/Field";
import type { Row } from "~/lib/api";
import { ESCOLAS_TABLE_NAME } from "~/lib/db";
import { type DialogProps, dialogs } from "~/stores/dialogs";
import { useTables } from "~/stores/tables";

type UnidadeFormProps = DialogProps & {
  /** Escola a editar; sem ela, escola nova. */
  row?: Row;
};

// Cadastro de uma escola (tabela ESCOLAS), num dialogo. Grava sozinho.
function UnidadeForm(props: UnidadeFormProps) {
  const [, actions] = useTables();
  const [values, setValues] = createStore({
    nome: props.row?.nome ?? "",
    telefone: props.row?.telefone ?? "",
  });

  const save = async () => {
    if (props.row)
      await actions.update(
        ESCOLAS_TABLE_NAME,
        Number(props.row.id),
        snapshot(values),
      );
    else await actions.insert(ESCOLAS_TABLE_NAME, snapshot(values));
  };

  return (
    <EntryDialog
      title={props.row ? "Editar escola" : "Nova escola"}
      confirmLabel="Salvar"
      onConfirm={save}
      onClose={props.onClose}
    >
      <div class="flex flex-col gap-4 [&_label]:font-semibold [&_label]:text-slate-200">
        <Field label="Nome">
          <Input
            placeholder="UME Monte Cabrão"
            value={values.nome}
            onInput={(e) => {
              const { value } = e.currentTarget;
              setValues((d) => {
                d.nome = value;
              });
            }}
          />
        </Field>

        <Field label="Telefone">
          <Input
            inputmode="numeric"
            placeholder="(13) 3333-3333"
            value={values.telefone}
            onInput={(e) => {
              const { value } = e.currentTarget;
              setValues((d) => {
                d.telefone = value;
              });
            }}
          />
        </Field>
      </div>
    </EntryDialog>
  );
}

export function showUnidadeForm(row?: Row) {
  return dialogs.open(UnidadeForm, { row });
}
