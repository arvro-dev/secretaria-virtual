import { createSignal } from "solid-js";

import { type Status, onStatus, ping } from "~/lib/api";

// Status do componente nativo, pela última chamada à API. "unknown" até a
// primeira resposta. Sem verificação periódica: atualiza a cada chamada.
const [status, setStatus] = createSignal<Status | "unknown">("unknown");

if (typeof window !== "undefined") {
  onStatus(setStatus);
  void ping(); // ao abrir o app
}

export function useNativeStatus() {
  return status;
}
