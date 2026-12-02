import { For, Repeat, onSettled } from "solid-js";

import { useSearchParams } from "@solidjs/router";

import { PaperPage } from "~/components/ui/PaperPage";
import { imagem } from "~/lib/api";
import {
  CRACHA_FOTO,
  CRACHA_TABLE_NAME,
  ESCOLAS_TABLE_NAME,
  parseCrachaTable,
} from "~/lib/db";
import { useTables } from "~/stores/tables";

import { type CrachaInfo, CrachaPreview } from "./CrachaPreview";

// Link: ?table=2026,MONTE CABRAO,regular,1º,A;...&ids=3,7;2
// Cada grupo de ids (separados por ";") e da tabela na mesma posicao.
export function CrachaPrint() {
  const [search] = useSearchParams();
  const [view, actions] = useTables();

  const tables = () =>
    String(search.table ?? "")
      .split(";")
      .filter(Boolean)
      .map(parseCrachaTable);
  const ids = () =>
    String(search.ids ?? "")
      .split(";")
      .map((g) => g.split(",").map(Number));

  onSettled(() => {
    actions.load(ESCOLAS_TABLE_NAME);
    tables().forEach((info) => actions.load(CRACHA_TABLE_NAME(info)));
  });

  // Recalculada quando as tabelas chegam; id que nao existe nao gera cracha.
  const crachas = (): CrachaInfo[] =>
    tables().flatMap((info, i) => {
      const umeTel =
        view.rows(ESCOLAS_TABLE_NAME).find((r) => r.nome === info.ume)
          ?.telefone ?? "";
      return view
        .rows(CRACHA_TABLE_NAME(info))
        .filter((row) => ids()[i]?.includes(Number(row.id)))
        .map((row) => ({
          ume: info.ume,
          ano: info.ano,
          sala: `${info.sala}-${info.turma}`,
          umeTel,
          nome: row.nome,
          resTel: row.telefone,
          responsavel: row.responsavel,
          autorizados: row.autorizados?.split(";") ?? [],
          foto: row.foto && imagem.url(CRACHA_FOTO(info, row.foto)),
        }));
    });

  // No maximo 4 crachas por folha.
  const pages = () => {
    const all = crachas();
    return Array.from({ length: Math.ceil(all.length / 4) }, (_, p) =>
      all.slice(p * 4, p * 4 + 4),
    );
  };

  return (
    <div class="flex flex-col items-center gap-4 bg-gray-200">
      <For each={pages()}>
        {(page) => (
          <PaperPage orientation="horizontal" size="a4">
            <div class="size-full flex items-center justify-around">
              <Repeat count={4}>
                {(i) =>
                  page[i] ? (
                    <CrachaPreview {...page[i]} />
                  ) : (
                    <div class="w-58 h-180"></div>
                  )
                }
              </Repeat>
            </div>
          </PaperPage>
        )}
      </For>
    </div>
  );
}
