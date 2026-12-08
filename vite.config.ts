import { defineConfig } from "vite";
import { nitro } from "nitro/vite";
import solid from "@solidjs/vite-plugin";
import { fileRoutes } from "filesystem-routing/vite";
import tailwindcss from "@tailwindcss/vite";
import { svgComponent } from "./vite/svg.ts";

// Pasta do site no servidor: "/secretaria-virtual" no GitHub Pages (BASE_PATH
// no build); vazio quando o site fica na raiz.
const base = (process.env.BASE_PATH ?? "").replace(/\/$/, "") + "/";

export default defineConfig({
  base,
  plugins: [
    svgComponent(),
    fileRoutes(),
    // "extensions" faz o Solid compilar tambem os modulos de rota e de svg,
    // cujos ids nao sao um caminho de arquivo comum.
    solid({ start: true, ssr: true, extensions: [".jsx", ".tsx"] }),
    tailwindcss(),
    nitro(),
  ],
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    // O Chrome 109 e o ultimo do Windows 8 e nao entende oklch() nem
    // color-mix(), usados pelo Tailwind: o build gera as cores equivalentes.
    cssTarget: "chrome109",
  },
  nitro: {
    preset: "static",
    baseURL: base,
    prerender: {
      crawlLinks: true,
      failOnError: true,
      routes: ["/", "/404.html", "/crachas/imprimir"]
    },
    hooks: {
      // O crawler do Nitro nao enxerga o href de um <a> que vem depois do
      // _hk=123 (sem aspas) do Solid 2, e a pagina ficaria fora do build.
      "prerender:generate"(route) {
        if (route.fileName?.endsWith(".html"))
          route.contents = route.contents?.replace(/ _hk=(\w+)/g, " _hk=\"$1\"");
      },
    },
  },
});
