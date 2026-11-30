import { Loading } from "solid-js";

import { createRouter, eagerPreload } from "@solidjs/router";
import { fileRoutes } from "@solidjs/router/fs";

import { pageRoutes } from "virtual:file-routes";

import "./app.css";
import { DialogHost } from "./components/ui/dialogs/DialogHost";
import { sendPending } from "./lib/api";

export const appStyle = {
  bgCol1: "bg-slate-800",
  bgCol2: "bg-slate-700",
  textCol1: "text-slate-100",
  textCol2: "",
  borderCol1: "border-slate-300",
};

// Cada pagina e um arquivo .js separado, baixado so quando aberta. O
// eagerPreload baixa o das paginas linkadas assim que o navegador fica
// ocioso, para o clique trocar de pagina sem esperar o download.
const Router = createRouter({
  routes: fileRoutes(pageRoutes),
  preloadLinks: eagerPreload({ all: true }),
});

// Tenta enviar o que ficou pendente. Sem "await": a tela nao espera o envio,
// e com o componente nativo fora do ar as linhas so continuam pendentes.
void sendPending();

export default function App() {
  return (
    <Router>
      {(props) => (
        <>
          <Loading>{props.children}</Loading>
          <DialogHost />
        </>
      )}
    </Router>
  );
}
