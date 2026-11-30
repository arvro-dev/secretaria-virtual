import { For } from "solid-js";

import { dialogs, useDialogs } from "~/stores/dialogs";

// Desenha a pilha de diálogos (stores/dialogs.ts). Só o topo fica visível;
// os de baixo ficam escondidos, mas montados, para manter o que foi digitado.
export function DialogHost() {
  const stack = useDialogs();

  return (
    <For each={stack()}>
      {(entry, i) => {
        // O componente de cada entrada nunca muda: basta usá-lo direto, sem
        // <Dynamic> (obsoleto no Solid 2) nem dynamic().
        const Dialog = entry.component;
        return (
          <div class={{ hidden: i() !== stack().length - 1 }}>
            <Dialog {...entry.props} onClose={() => dialogs.close(entry.id)} />
          </div>
        );
      }}
    </For>
  );
}
