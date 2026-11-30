import { createSignal } from "solid-js";

import { type Status, onStatus } from "~/lib/api";

// Status do componente nativo, pela última chamada à API. "unknown" até a
// primeira resposta. Atualiza a cada chamada
// (e o App faz um ping ao abrir e a cada 30 s).
const [status, setStatus] = createSignal<Status | "unknown">("unknown");

if (typeof window !== "undefined") onStatus(setStatus);

export function useNativeStatus() {
  return status;
}
