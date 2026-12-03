import { onSettled } from "solid-js";

import { AppLayout } from "~/components/layouts/AppLayout";
import { useWorkspace } from "~/stores/workspace";

export default function SobrePage() {
  const [_, setWorkspace] = useWorkspace();
  onSettled(() => {
    setWorkspace("SOBRE");
  });

  return (
    <AppLayout>
      <div class="h-full overflow-y-auto p-8">
        <section class="mx-auto flex max-w-3xl flex-col gap-4 text-lg">
          <p>Feito para você 😉</p>
          <p>
            A Secretaria Virtual foi desenvolvida com o principal intuito de
            facilitar o trabalho do secretário escolar da prefeitura de Santos.
          </p>
          <p>
            O site roda no navegador, e os dados ficam no seu computador, em
            planilhas .csv que abrem no Excel. Quem grava esses arquivos é o
            componente nativo (nat_comp), um pequeno programa que fica na
            bandeja do Windows.
          </p>
          <p class="text-slate-300">
            <a
              href="https://github.com/arvro-dev/secretaria-virtual"
              target="_blank"
              rel="noopener noreferrer"
              class="text-sky-600 hover:underline"
            >
              Repositório no GitHub
            </a>
            {" · "}
            <a
              href="https://github.com/arvro-dev/secretaria-virtual/blob/main/LICENSE"
              target="_blank"
              rel="noopener noreferrer"
              class="text-sky-600 hover:underline"
            >
              Licença GPL-3.0
            </a>
          </p>
        </section>
      </div>
    </AppLayout>
  );
}
