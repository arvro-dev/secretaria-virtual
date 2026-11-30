import ErrorIcon from "~/assets/error.svg";
import Button from "~/components/ui/Button";
import { type DialogProps, dialogs } from "~/stores/dialogs";

import { Modal } from "./Modal";

type ErrorDialogProps = DialogProps & {
  title: string;
  message: string;
};

// Erro com um botão "OK".
export function ErrorDialog(props: ErrorDialogProps) {
  return (
    <Modal
      title={props.title}
      icon={<ErrorIcon class="shrink-0 text-red-400" />}
      onClose={props.onClose}
      footer={
        <Button variant="danger" class="w-28" onClick={() => props.onClose()}>
          OK
        </Button>
      }
    >
      <p class="whitespace-pre-line">{props.message}</p>
    </Modal>
  );
}

/** Mostra o erro (ApiError, OfflineError, Error ou texto) por cima do que estiver aberto. */
export function showError(error: unknown, title = "Erro") {
  const message =
    error instanceof Error
      ? error.message
      : String(error ?? "Erro desconhecido.");
  return dialogs.open(ErrorDialog, { title, message });
}
