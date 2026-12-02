import { For, Show, createSignal, createStore, snapshot } from "solid-js";

import type { JSX } from "@solidjs/web";

import { EditableSelect } from "~/components/ui/controls/EditableSelect";
import { FileInput } from "~/components/ui/controls/FileInput";
import { Input } from "~/components/ui/controls/Input";
import { Select } from "~/components/ui/controls/Select";
import { EntryDialog } from "~/components/ui/dialogs/EntryDialog";
import { showMessage } from "~/components/ui/dialogs/MessageDialog";
import { Field } from "~/components/ui/forms/Field";
import { showUnidadeForm } from "~/features/unidades/UnidadeForm";
import { OfflineError, type Row, imagem } from "~/lib/api";
import {
  CRACHA_FOTO,
  CRACHA_TABLE_NAME,
  type CrachaTable,
  ESCOLAS_TABLE_NAME,
  SALAS,
  type SalaKey,
  type TipoCrachaKey,
} from "~/lib/db";
import { type DialogProps, dialogs } from "~/stores/dialogs";
import { useTables } from "~/stores/tables";

// Tudo o que o cracha precisa para ser gravado: onde (escola, ano, tipo,
// sala) e as colunas da linha.
type CrachaFormValues = CrachaTable & {
  nome: string;
  telefone: string;
  responsavel: string;
  autorizados: string;
};

type CrachaFormProps = DialogProps & {
  /** Tabela onde o formulario abre; a linha, ao editar, esta nela. */
  filter: CrachaTable;
  /** Linha a editar; sem ela, cracha novo. */
  row?: Row;
};

// Formulario do cracha, num dialogo. Grava sozinho: linha, tabela e foto.
function CrachaForm(props: CrachaFormProps) {
  const [view, actions] = useTables();
  const [values, setValues] = createStore<CrachaFormValues>(
    (d) => {
      Object.assign(d, props.filter);
      for (const key of [
        "nome",
        "telefone",
        "responsavel",
        "autorizados",
      ] as const)
        d[key] = props.row?.[key] ?? "";
    },
    {
      ume: "",
      ano: 0,
      tipo: "regular",
      sala: "1º",
      nome: "",
      turma: "A",
      telefone: "",
      responsavel: "",
      autorizados: "",
    },
  );
  const [foto, setFoto] = createSignal<File | null>(null);
  const [previewUrl, setPreviewUrl] = createSignal<string | null>(
    props.row?.foto
      ? imagem.url(CRACHA_FOTO(props.filter, props.row.foto))
      : null,
  );

  const set = <K extends keyof CrachaFormValues>(
    key: K,
    value: CrachaFormValues[K],
  ) =>
    setValues((d) => {
      d[key] = value;
    });

  const handleFoto = (event: Event & { currentTarget: HTMLInputElement }) => {
    const file = event.currentTarget.files?.[0] ?? null;
    setFoto(file);
    if (file) setPreviewUrl(URL.createObjectURL(file));
  };

  const save = async () => {
    const v = snapshot(values);
    if (!v.turma.trim()) throw new Error("Informe a turma.");
    const table = CRACHA_TABLE_NAME(v);
    const row: Row = {
      nome: v.nome,
      telefone: v.telefone,
      responsavel: v.responsavel,
      autorizados: v.autorizados,
      foto: props.row?.foto ?? "",
    };

    // Mesma tabela: edita. Escola, ano, tipo, sala ou turma mudaram: muda de tabela.
    const oldTable = CRACHA_TABLE_NAME(props.filter);
    let id = Number(props.row?.id);
    if (props.row && oldTable === table) await actions.update(table, id, row);
    else {
      if (props.row) await actions.remove(oldTable, id);
      id = await actions.insert(table, row);
    }

    // Foto depois da linha: o nome e "NOME DA CRIANCA ID" (ex.: "JOAO MESSIAS 32"),
    // e a coluna foto guarda esse nome. Fotos nao ficam na fila: fora do ar (ou
    // com a linha ainda na fila, id < 0), so avisa.
    const file = foto();
    if (!file) return;
    const name = `${v.nome} ${id}`.toUpperCase().replace(/[\\/:*?"<>|]/g, ""); // proibidos em nome de arquivo
    try {
      if (id > 0) {
        await imagem.save(CRACHA_FOTO(v, name), file);
        if (row.foto !== name)
          await actions.update(table, id, { ...row, foto: name });
        return;
      }
    } catch (e) {
      if (!(e instanceof OfflineError)) throw e;
    }
    showMessage(
      "Foto não salva",
      "O componente nativo está fora do ar. O crachá foi salvo; edite-o e escolha a foto de novo quando ele voltar.",
    );
  };

  const escolas = () => view.rows(ESCOLAS_TABLE_NAME);

  return (
    <EntryDialog
      title={props.row ? "Editar crachá" : "Novo crachá"}
      confirmLabel={props.row ? "Salvar" : "Criar crachá"}
      onConfirm={save}
      onClose={props.onClose}
    >
      <div class="flex flex-col gap-4 [&_label]:font-semibold [&_label]:text-slate-200">
        <Field label="Escola">
          <EditableSelect
            options={escolas().map((e) => e.nome)}
            value={values.ume}
            onChange={(ume) => set("ume", ume)}
            onAdd={() => showUnidadeForm()}
            onEdit={(nome) =>
              showUnidadeForm(escolas().find((e) => e.nome === nome))
            }
          />
        </Field>

        <Field label="Nome">
          <Input
            placeholder="Maria da Silva"
            value={values.nome}
            onInput={(e) => set("nome", e.currentTarget.value)}
          />
        </Field>

        <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Sala">
            <Select
              value={values.sala}
              onChange={(e) => set("sala", e.currentTarget.value as SalaKey)}
            >
              <For each={SALAS}>
                {(sala) => <option value={sala}>{sala}</option>}
              </For>
            </Select>
          </Field>

          <Field label="Ano">
            <Input
              type="number"
              placeholder="2026"
              value={values.ano}
              onInput={(e) => set("ano", e.currentTarget.valueAsNumber)}
            />
          </Field>
        </div>

        <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Turma">
            <Input
              placeholder="A"
              value={values.turma}
              onInput={(e) => set("turma", e.currentTarget.value)}
            />
          </Field>

          <Field label="Tipo de crachá">
            <Select
              value={values.tipo}
              onChange={(e) =>
                set("tipo", e.currentTarget.value as TipoCrachaKey)
              }
            >
              <option value="regular">Regular</option>
              <option value="jornada ampliada">Jornada ampliada</option>
            </Select>
          </Field>
        </div>

        <Field label="Telefone">
          <Input
            inputmode="numeric"
            placeholder="000123"
            value={values.telefone}
            onInput={(e) => set("telefone", e.currentTarget.value)}
          />
        </Field>

        <Field label="Responsável">
          <Input
            placeholder="Maria da Silva"
            value={values.responsavel}
            onInput={(e) => set("responsavel", e.currentTarget.value)}
          />
        </Field>

        <Field label="Autorizados">
          <Input
            placeholder="José; Débora; Gabriel"
            value={values.autorizados}
            onInput={(e) => set("autorizados", e.currentTarget.value)}
          />
        </Field>

        <div class="flex items-center gap-4">
          <div class="flex h-40 w-30 shrink-0 items-center justify-center overflow-hidden rounded-md border border-dashed border-slate-500 bg-slate-900/40">
            <Show
              when={previewUrl()}
              fallback={<span class="text-xs text-slate-400">Sem foto</span>}
            >
              {(url) => (
                <img
                  src={url()}
                  alt="Pré-visualização da foto"
                  class="h-full w-full object-cover"
                  onError={() => setPreviewUrl(null)}
                />
              )}
            </Show>
          </div>
          <FileInput
            accept="image/*"
            class="text-slate-300"
            onChange={handleFoto}
          />
        </div>
      </div>
    </EntryDialog>
  );
}

/** Abre o formulario ja preenchido com o filtro da tela (e a linha, ao editar). */
export function showCrachaForm(filter: CrachaTable, row?: Row) {
  return dialogs.open(CrachaForm, { filter, row });
}
