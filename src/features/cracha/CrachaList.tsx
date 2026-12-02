import Button from "~/components/ui/Button";
import { SelectableList } from "~/components/ui/SelectableList";

type CrachaListProps = {
  list: CrachaListInfo[];
  class?: string;
  selected: string[];
  onSelectionChange: (ids: string[]) => void;
  onEdit: (id: string) => void;
};

export type CrachaListInfo = {
  id: string;
  nome: string;
  sala: string;
};

const columns = {
  sala: "Sala",
  nome: "Nome",
};

export function CrachaList(props: CrachaListProps) {
  return (
    <SelectableList
      class={props.class}
      items={props.list}
      columns={columns}
      selected={props.selected}
      onSelectionChange={props.onSelectionChange}
      actions={(item) => (
        <Button class="px-4" size="sm" onClick={() => props.onEdit(item.id)}>
          Editar
        </Button>
      )}
    />
  );
}
