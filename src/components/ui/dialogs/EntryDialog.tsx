import { For, Show, createSignal, createStore, snapshot } from "solid-js";

import type { JSX } from "@solidjs/web";

import Button from "~/components/ui/Button";
import { Input } from "~/components/ui/controls/Input";
import { Field } from "~/components/ui/forms/Field";
import { type DialogProps, dialogs } from "~/stores/dialogs";

import { showError } from "./ErrorDialog";
import { Modal } from "./Modal";

export type EntryField = {
  name: string;
  label: string;
  value?: string;
  type?: "text" | "number";
  placeholder?: string;
  /** Texto de ajuda embaixo do campo. */
  hint?: string;
};

export type EntryValues = Record<string, string>;

type EntryDialogProps = DialogProps & {
  title: string;
  fields: EntryField[];
  submitLabel?: string;
  /**
   * Recebe os valores digitados. Se der certo, o diálogo fecha; se lançar
   * erro, ele aparece num ErrorDialog por cima e o formulário continua aberto.
   */
  onSubmit: (values: EntryValues) => void | Promise<void>;
};

// Formulário com os campos pedidos e os botões "Cancelar" e salvar.
export function EntryDialog(props: EntryDialogProps) {
  const [values, setValues] = createStore<EntryValues>((draft) => {
    for (const f of props.fields) draft[f.name] = f.value ?? "";
  }, {});
  const [busy, setBusy] = createSignal(false);

  const submit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = async (e) => {
    e.preventDefault();
    if (busy()) return;
    setBusy(true);
    try {
      await props.onSubmit(snapshot(values));
      props.onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={props.title} onClose={props.onClose}>
      <form class="flex flex-col gap-4" onSubmit={submit} novalidate>
        <For each={props.fields}>
          {(field) => (
            <Field label={field.label}>
              <Input
                type={field.type ?? "text"}
                placeholder={field.placeholder}
                value={values[field.name]}
                onInput={(e) => {
                  const { value } = e.currentTarget;
                  setValues((draft) => {
                    draft[field.name] = value;
                  });
                }}
              />
              <Show when={field.hint}>
                <p class="text-xs text-slate-400">{field.hint}</p>
              </Show>
            </Field>
          )}
        </For>

        <div class="flex justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="secondary"
            class="w-28"
            onClick={() => props.onClose()}
          >
            Cancelar
          </Button>
          <Button type="submit" class="w-28" disabled={busy()}>
            {props.submitLabel ?? "Salvar"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function showEntry(props: Omit<EntryDialogProps, keyof DialogProps>) {
  return dialogs.open(EntryDialog, props);
}
