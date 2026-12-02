import { createSignal } from "solid-js";

const [workspace, setWorkspace] = createSignal("");

export function useWorkspace(){
  return[workspace, setWorkspace] as const;
}