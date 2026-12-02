import { appStyle } from "~/app";
import Button from "~/components/ui/Button";

type CrachaFooterProps = {
  onNew: () => void;
  onDelete: () => void;
  onPrint: () => void;
};

export function CrachaFooter(props: CrachaFooterProps) {
  return (
    <div
      class={`flex gap-3 border-t p-4 ${appStyle.bgCol1} ${appStyle.textCol1} ${appStyle.borderCol1}`}
    >
      <Button class="ml-auto w-38" onClick={() => props.onDelete()}>
        Excluir
      </Button>
      <Button class="w-38" onClick={() => props.onNew()}>
        Novo
      </Button>
      <Button class="w-38" onClick={() => props.onPrint()}>
        Imprimir
      </Button>
    </div>
  );
}
