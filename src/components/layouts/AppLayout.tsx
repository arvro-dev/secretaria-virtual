import type { JSX } from "@solidjs/web";

import { appStyle } from "~/app";
import InfoIcon from "~/assets/info.svg";
import { NativeStatus } from "~/features/native/NativeStatus";
import { url } from "~/lib/url";
import { useWorkspace } from "~/stores/workspace";

type AppLayoutProps = {
  children?: JSX.Element;
};

export function AppLayout(props: AppLayoutProps) {
  const [workspace] = useWorkspace();
  return (
    <main
      class={`h-screen flex flex-col ${appStyle.bgCol2} ${appStyle.textCol1}`}
    >
      <nav
        class={`no-print relative px-5 flex flex-row justify-center items-center gap-3 ${appStyle.bgCol1}`}
      >
        <span class="absolute mx-5 bottom-0 left-0 text-lg font-semibold">
          {workspace()}
        </span>
        <a
          href={url("/")}
          class="py-5 text-4xl font-bold text-center cursor-pointer hover:underline"
        >
          SECRETARIA VIRTUAL
        </a>

        <div class="absolute mx-5 bottom-0 right-0 text-lg flex flex-row items-center gap-5">
          <NativeStatus />
          <a
            class="flex items-center gap-1 hover:underline"
            href={url("/sobre")}
          >
            <InfoIcon />
            Sobre...
          </a>
        </div>
      </nav>

      <div class="min-h-0 flex-1">{props.children}</div>
    </main>
  );
}
