import { createUniqueId, onSettled } from "solid-js";

import type { JSX } from "@solidjs/web";

import { twMerge } from "tailwind-merge";

type ModalProps = {
  title: string;
  /** Fecha com Esc. */
  onClose: () => void;
  icon?: JSX.Element;
  /** Botões, alinhados à direita. */
  footer?: JSX.Element;
  class?: string;
  children?: JSX.Element;
};

// Janela sobre a tela, com fundo escurecido. Base de todos os diálogos.
export function Modal(props: ModalProps) {
  const titleId = createUniqueId();
  let panel!: HTMLDivElement;

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      // Só o diálogo visível (topo da pilha) responde.
      if (e.key === "Escape" && panel.getClientRects().length > 0)
        props.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        class={twMerge(
          "flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-600 bg-slate-800 text-slate-100 shadow-2xl shadow-black/40 motion-safe:animate-dialog-in",
          props.class,
        )}
      >
        <div class="px-5 pt-4 pb-2">
          <div class="mx-auto w-fit flex gap-2">
            {props.icon}
            <h2 id={titleId} class="text-lg font-semibold">
              {props.title}
            </h2>
          </div>
        </div>

        <div class="overflow-y-auto px-5 pt-2 pb-5">{props.children}</div>

        {props.footer && (
          <div class="flex justify-end gap-3 bg-slate-900/40 px-5 py-3">
            {props.footer}
          </div>
        )}
      </div>
    </div>
  );
}
