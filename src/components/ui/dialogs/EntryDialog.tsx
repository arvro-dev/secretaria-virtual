import { createSignal, createUniqueId } from "solid-js";

import type { JSX } from "@solidjs/web";

import Button from "~/components/ui/Button";
import { type DialogProps, dialogs } from "~/stores/dialogs";

import { showError } from "./ErrorDialog";
import { Modal } from "./Modal";

type EntryDialogProps = {
  title: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Se der certo, o dialogo fecha; se lancar erro, ele aparece por cima e o dialogo fica aberto. */
  onConfirm: () => void | Promise<void>;
  /** Fecha o dialogo (Cancelar, Esc ou depois de confirmar). */
  onClose: () => void;
  /** O conteudo (o formulario). */
  children?: JSX.Element;
};

// Dialogo com conteudo de fora e os botoes Cancelar/Confirmar sempre visiveis
// embaixo. Enter num campo tambem confirma.
export function EntryDialog(props: EntryDialogProps) {
  const formId = createUniqueId();
  const [busy, setBusy] = createSignal(false);

  const confirm: JSX.EventHandler<HTMLFormElement, SubmitEvent> = async (e) => {
    e.preventDefault();
    if (busy()) return;
    setBusy(true);
    try {
      await props.onConfirm();
      props.onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={props.title}
      onClose={props.onClose}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={() => props.onClose()}
          >
            {props.cancelLabel ?? "Cancelar"}
          </Button>
          <Button type="submit" form={formId} disabled={busy()}>
            {props.confirmLabel ?? "Confirmar"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={confirm} novalidate>
        {props.children}
      </form>
    </Modal>
  );
}

type ConfirmProps = DialogProps & {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
};

function ConfirmDialog(props: ConfirmProps) {
  return (
    <EntryDialog
      title={props.title}
      confirmLabel={props.confirmLabel}
      onConfirm={props.onConfirm}
      onClose={props.onClose}
    >
      <p class="whitespace-pre-line">{props.message}</p>
    </EntryDialog>
  );
}

/** Pergunta antes de agir: onConfirm so roda se a pessoa confirmar. */
export function showConfirm(props: Omit<ConfirmProps, keyof DialogProps>) {
  return dialogs.open(ConfirmDialog, props);
}
