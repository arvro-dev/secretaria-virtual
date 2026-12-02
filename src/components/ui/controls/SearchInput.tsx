import { omit } from "solid-js";

import type { JSX } from "@solidjs/web";

import { twMerge } from "tailwind-merge";

import SearchIcon from "~/assets/search.svg";

import { useField } from "../forms/Field";
import { baseClass } from "./Input";

type SearchInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  "class"
> & {
  class?: string;
  /** Clique no botao de pesquisa, com o texto digitado. */
  onSearch?: (text: string) => void;
};

export function SearchInput(props: SearchInputProps) {
  const rest = omit(props, "class", "id", "onSearch");
  const field = useField();
  let input!: HTMLInputElement;

  return (
    <div class="relative">
      <input
        ref={input}
        type="text"
        {...rest}
        id={props.id ?? field?.id}
        class={twMerge(baseClass, props.class ?? "")}
      />
      <button
        type="button"
        aria-label="Pesquisar"
        onClick={() => props.onSearch?.(input.value)}
        class="flex justify-around absolute w-14 right-0 top-1/2 -translate-y-1/2 opacity-50 cursor-pointer text-gray-900"
      >
        <SearchIcon />
      </button>
    </div>
  );
}
