/// <reference types="vite/client" />
/// <reference types="filesystem-routing/types" />

// Os .svg de src/assets sao importados como componentes (ver vite/svg.ts).
// O caminho mais especifico vence o "*.svg" (texto) do vite/client.
declare module "~/assets/*.svg" {
  const component: import("solid-js").Component<
    import("@solidjs/web").JSX.SvgSVGAttributes<SVGSVGElement>
  >;
  export default component;
}
