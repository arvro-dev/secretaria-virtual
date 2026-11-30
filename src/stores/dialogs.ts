import { createSignal } from "solid-js";
import type { Component } from "solid-js";

// Pilha de diálogos. Só o do topo aparece; ao fechá-lo, volta o de baixo.
// Ex.: um EntryDialog aberto e, ao salvar, um ErrorDialog por cima dele; ao
// fechar o erro, o formulário reaparece como estava.
//
// Os de baixo continuam montados (escondidos), para não perder o que foi
// digitado. A pilha é desenhada pelo <DialogHost /> (no app.tsx).

/** Props que todo diálogo recebe do store. */
export type DialogProps = {
  /** Fecha o diálogo (tira da pilha). */
  onClose: () => void;
};

export type DialogEntry = {
  id: number;
  component: Component<any>;
  props: object;
};

const [stack, setStack] = createSignal<DialogEntry[]>([]);
let lastId = 0;

function close(id: number) {
  setStack((list) => list.filter((d) => d.id !== id));
}

export const dialogs = {
  /**
   * Põe o diálogo no topo da pilha. "props" são as do componente, menos
   * onClose, que o store passa. Devolve a função que fecha o diálogo.
   */
  open<P extends DialogProps>(
    component: Component<P>,
    props: Omit<P, keyof DialogProps>,
  ): () => void {
    const id = ++lastId;
    setStack((list) => [...list, { id, component, props }]);
    return () => close(id);
  },

  close,
};

export function useDialogs() {
  return stack;
}
