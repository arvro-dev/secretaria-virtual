import { HydrationScript } from "@solidjs/web";
import type { JSX } from "@solidjs/web";

import { url } from "~/lib/url";

export default function Document(props: { children?: JSX.Element }) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href={url("/favicon.ico")} />
        <HydrationScript />
      </head>
      <body>{props.children}</body>
    </html>
  );
}
