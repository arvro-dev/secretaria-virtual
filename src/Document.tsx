import { HydrationScript } from "@solidjs/web";
import type { JSX } from "@solidjs/web";

import { url } from "~/lib/url";

export default function Document(props: { children?: JSX.Element }) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />

        <meta
          name="google-site-verification"
          content="BrVV18SwVj999lik28Y-k9XJZzntHIWuSgHl3mFir2k"
        />
        <title>Secretaria Virtual</title>
        <meta
          name="description"
          content="Ferramenta de código aberto para facilitar o trabalho do secretário escolar da prefeitura de Santos."
        />
        <link rel="icon" href={url("/favicon.ico")} />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
