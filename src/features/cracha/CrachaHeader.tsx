import { For, createStore, onSettled } from "solid-js";

import { appStyle } from "~/app";
import { Input } from "~/components/ui/controls/Input";
import { SearchInput } from "~/components/ui/controls/SearchInput";
import { Select } from "~/components/ui/controls/Select";
import { Field } from "~/components/ui/forms/Field";
import {
  type CrachaPasta,
  ESCOLAS_TABLE_NAME,
  SALAS,
  type SalaKey,
} from "~/lib/db";
import { useTables } from "~/stores/tables";

/** O que esta escolhido no cabecalho: a pasta e a sala (ou todas). */
export type CrachaFilter = CrachaPasta & { sala: SalaKey | "TODOS" };

type CrachaHeaderProps = {
  /** Chamado a cada mudanca, com todos os campos. */
  onChange?: (filter: CrachaFilter) => void;
  /** Clique no botao de pesquisa, com o texto digitado. */
  onSearch?: (text: string) => void;
};

export function CrachaHeader(props: CrachaHeaderProps) {
  const [view, actions] = useTables();

  const [filter, setFilter] = createStore<CrachaFilter>({
    ume: "",
    sala: "1º",
    tipo: "regular",
    ano: new Date().getFullYear(),
  });

  // Um campo mudou: grava no store e avisa com o filtro completo (o store so
  // mostra o valor novo depois, entao o objeto enviado e montado aqui).
  const set = <K extends keyof CrachaFilter>(
    key: K,
    value: CrachaFilter[K],
  ) => {
    setFilter((f) => {
      f[key] = value;
    });
    props.onChange?.({ ...filter, [key]: value });
  };

  // Ao abrir: carrega as escolas, ja escolhe a primeira e avisa o filtro.
  onSettled(() => {
    actions
      .load(ESCOLAS_TABLE_NAME)
      .catch(() => [])
      .then((escolas) => set("ume", escolas[0]?.nome ?? ""));
  });

  return (
    <div
      class={`flex items-end gap-3 p-4 border-b [&_select,input]:py-1 ${appStyle.bgCol1} ${appStyle.textCol1} ${appStyle.borderCol1}`}
    >
      <Field label="Escola" class="min-w-0 flex-1">
        <Select
          value={filter.ume}
          onChange={(e) => set("ume", e.currentTarget.value)}
        >
          <For each={view.rows(ESCOLAS_TABLE_NAME)}>
            {(escola) => <option value={escola.nome}>{escola.nome}</option>}
          </For>
          <option value="">Selecione a escola...</option>
        </Select>
      </Field>

      <Field label="Sala" class="shrink-0">
        <Select
          value={filter.sala}
          onChange={(e) =>
            set("sala", e.currentTarget.value as CrachaFilter["sala"])
          }
        >
          <For each={SALAS}>
            {(sala) => <option value={sala}>{sala}</option>}
          </For>
          <option value="TODOS">Todos</option>
        </Select>
      </Field>

      <Field label="Tipo de crachá" class="shrink-0">
        <Select
          value={filter.tipo}
          onChange={(e) =>
            set("tipo", e.currentTarget.value as CrachaFilter["tipo"])
          }
        >
          <option value="regular">Regular</option>
          <option value="jornada ampliada">Jornada ampliada</option>
        </Select>
      </Field>

      <Field label="Ano" class="shrink-0">
        <Input
          type="number"
          inputmode="numeric"
          value={filter.ano}
          onInput={(e) => set("ano", e.currentTarget.valueAsNumber)}
        />
      </Field>

      <Field label="Pesquisar" class="min-w-0 flex-1">
        <SearchInput
          placeholder="Buscar por nome..."
          onSearch={props.onSearch}
        />
      </Field>
    </div>
  );
}
