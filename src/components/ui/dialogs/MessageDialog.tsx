import InfoIcon from "~/assets/info.svg";
import Button from "~/components/ui/Button";
import { type DialogProps, dialogs } from "~/stores/dialogs";

import { Modal } from "./Modal";

type MessageDialogProps = DialogProps & {
  title: string;
  message: string;
};

// Aviso com um botão "OK".
export function MessageDialog(props: MessageDialogProps) {
  return (
    <Modal
      title={props.title}
      icon={<InfoIcon class="shrink-0 text-blue-400" />}
      onClose={props.onClose}
      footer={
        <Button class="w-28" onClick={() => props.onClose()}>
          OK
        </Button>
      }
    >
      <p class="whitespace-pre-line">{props.message}</p>
    </Modal>
  );
}

export function showMessage(title: string, message: string) {
  return dialogs.open(MessageDialog, { title, message });
}
