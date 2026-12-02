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
        <section class="mx-auto flex max-w-4xl flex-col items-center   gap-4">
          <p class="text-lg">Feito para você 😉.</p>
          <p class="text-slate-300">Ainda em desenvolvimento...</p>
        </section>
      </div>
    </AppLayout>
  );
}
