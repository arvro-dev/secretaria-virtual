import { Loading, onSettled } from "solid-js";

import { createRouter, intentPreload } from "@solidjs/router";
import { fileRoutes } from "@solidjs/router/fs";

import { pageRoutes } from "virtual:file-routes";

import "./app.css";
import { DialogHost } from "./components/ui/dialogs/DialogHost";
import { ping } from "./lib/api";
import { url } from "./lib/url";

export const appStyle = {
  bgCol1: "bg-slate-800",
  bgCol2: "bg-slate-700",
  textCol1: "text-slate-100",
  textCol2: "",
  borderCol1: "border-slate-300",
};

// Cada pagina e um arquivo .js separado, baixado so quando aberta. O
// intentPreload baixa o de uma pagina quando o mouse para sobre o link dela
// (ou ele recebe foco/toque), para o clique trocar de pagina sem esperar.
const Router = createRouter({
  routes: fileRoutes(pageRoutes),
  base: url(""),
  preloadLinks: intentPreload(),
});

export default function App() {
  onSettled(() => {
    const check = () => {
      if (!document.hidden) void ping();
    };
    check();
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  });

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
