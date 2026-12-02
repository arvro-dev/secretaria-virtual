import { For, Show } from "solid-js";

import { IconCidadeEducadora } from "~/components/brands/IconCidadeEducadora";
import IconSantos from "~/components/brands/IconSantos";

export type CrachaInfo = {
  ume: string;
  ano: number;
  nome: string;
  sala: string;
  umeTel: string;
  resTel: string;
  responsavel: string;
  autorizados: Array<String>;
  /** Endereco da foto (imagem.url). */
  foto?: string;
};

export function CrachaPreview(props: CrachaInfo) {
  return (
    <div class="w-fit bg-white text-black">
      <div class="w-58 h-90 flex flex-col justify-between px-2 border-2 overflow-hidden font-bold [&_h1]:text-[14pt] [&_h2]:text-[9pt] text-center">
        <h1>{props.ume}</h1>

        <span class="font-normal text-[12pt]">{props.umeTel}</span>

        <div class="relative flex flex-row items-center text-[14pt]">
          {/* Ano na vertical: um digito embaixo do outro, em pe. */}
          <span class="absolute ml-2 font-bold leading-none text-red-500 [text-orientation:upright] [writing-mode:vertical-lr]">
            {props.ano}
          </span>
          <div class="w-26 h-32 mx-auto border">
            {/* Sem foto (ou arquivo nao encontrado), fica so a moldura. */}
            <Show when={props.foto}>
              <img
                src={props.foto}
                alt=""
                class="size-full object-cover"
                onError={(e) => e.currentTarget.remove()}
              />
            </Show>
          </div>
        </div>

        <div class="h-26 border whitespace-break-spaces">{props.nome}</div>

        <h2>O uso deste crachá é obrigatório para utilizar o transporte.</h2>
      </div>

      <div class="w-58 h-90 px-1 border-2 overflow-hidden rotate-180">
        <div class="py-2 flex justify-between">
          <IconSantos class="text-[6.5px]" />

          <div class="flex flex-col justify-center text-center">
            <span class="font-bold text-[9.25px] leading-tight">
              PREFEITURA DE SANTOS
            </span>
            <span class="font-bold text-[6px] leading-tight">
              Secretaria de Educação
            </span>
          </div>

          <IconCidadeEducadora class="text-[8px]" />
        </div>

        <div class="px-1 font-bold [&_h2]:text-[9pt]">
          <h2 class="text-center">
            {`Ano: ${props.ano} - Turma: `}{" "}
            <span class="border-b">{props.sala}</span>{" "}
          </h2>
          <h2 class="text-center">Autorizados a buscar no ponto:</h2>

          <ol class="list-decimal list-outside pl-5 text-left *:my-2 text-[9pt]">
            <For each={Array.from({ length: 7 })} keyed={false}>
              {(_, i) => (
                <li>
                  <div class="flex justify-between">
                    <span>{props.autorizados[i] ?? ""}</span>
                    <span class="mr-5">{`${props.autorizados[i+7]? `${i+8}.` : ""} ${props.autorizados[i+7] ?? ""}`}</span>
                  </div>
                  <hr></hr>
                </li>
              )}
            </For>
          </ol>

          <h2>Telefones:</h2>
          <h2>{props.resTel}</h2>
          <hr />
          <h2>Responsável:</h2>
          <h2>{props.responsavel}</h2>
          <hr />
        </div>
      </div>
    </div>
  );
}
