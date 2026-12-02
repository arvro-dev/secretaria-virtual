import { For, Show, createSignal } from "solid-js";

import { twMerge } from "tailwind-merge";

import AddIcon from "~/assets/add.svg";
import EditIcon from "~/assets/edit.svg";

import Button from "../Button";
import { useField } from "../forms/Field";
import { baseClass } from "./Input";

type EditableSelectProps = {
  class?: string;
  id?: string;
  disabled?: boolean;
  options?: Array<string>;
  value?: string;
  onChange?: (value: string) => void;
  /** Botao "+": quem usa abre o cadastro de uma opcao nova. */
  onAdd?: () => void;
  /** Lapis de uma opcao: quem usa abre a edicao dela. */
  onEdit?: (option: string) => void;
};

// Lista de escolha com botoes para cadastrar e editar opcoes.
export function EditableSelect(props: EditableSelectProps) {
  const [isOpen, setIsOpen] = createSignal(false);
  const field = useField();

  // Escolhe e fecha (o cadastro/edicao abre num dialogo, por cima).
  const pick = (action: () => void) => {
    setIsOpen(false);
    action();
  };

  return (
    <div
      class={twMerge("relative w-full text-sm", props.class)}
      onFocusOut={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsOpen(false);
        }
      }}
    >
      <button
        type="button"
        id={props.id ?? field?.id}
        class={twMerge(baseClass, "flex justify-between")}
        disabled={props.disabled}
        aria-expanded={isOpen() ? "true" : "false"}
        onClick={() => setIsOpen(!isOpen())}
      >
        <span class={props.value ? "" : "text-gray-400"}>
          {props.value || "Selecione..."}
        </span>
        <span>▾</span>
      </button>

      <Show when={isOpen()}>
        <div class="absolute left-0 right-0 top-full z-50 mt-1 rounded-md border border-gray-200 bg-white p-1 text-gray-900 shadow-lg">
          <For each={props.options ?? []}>
            {(option) => (
              <div class="flex justify-between items-center px-2 w-full hover:bg-gray-100">
                <button
                  type="button"
                  class="flex-1 py-1 text-left"
                  onClick={() => pick(() => props.onChange?.(option))}
                >
                  {option}
                </button>

                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  class="bg-transparent"
                  aria-label={`Editar ${option}`}
                  onClick={() => pick(() => props.onEdit?.(option))}
                >
                  <EditIcon />
                </Button>
              </div>
            )}
          </For>

          <div class="mt-1 flex items-center justify-between gap-1 border-t border-gray-200 px-2 pt-2">
            <span class="text-gray-400">Nova opção...</span>

            <Button
              type="button"
              variant="primary"
              size="icon"
              aria-label="Nova opção"
              onClick={() => pick(() => props.onAdd?.())}
            >
              <AddIcon />
            </Button>
          </div>
        </div>
      </Show>
    </div>
  );
}
