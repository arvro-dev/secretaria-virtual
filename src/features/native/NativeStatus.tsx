import DnsIcon from "~/assets/dns.svg";
import { showEntry } from "~/components/ui/dialogs/EntryDialog";
import { showError } from "~/components/ui/dialogs/ErrorDialog";
import { showMessage } from "~/components/ui/dialogs/MessageDialog";
import { configuracao, ping, setPort } from "~/lib/api";
import { useNativeStatus } from "~/stores/native";

const labels = {
  online: "Componente nativo conectado",
  offline: "Componente nativo sem conexão",
  unknown: "Verificando o componente nativo...",
};

const offlineSteps =
  "Para voltar a gravar nos arquivos:\n\n" +
  "1. Procure o ícone da Secretaria Virtual perto do relógio do Windows. " +
  'Se ele estiver lá, clique nele e escolha "Reiniciar".\n' +
  "2. Se o ícone não aparecer, abra a Secretaria Virtual de novo. Ela " +
  "também inicia sozinha quando o computador é ligado.\n" +
  "3. Clique de novo neste ícone para conferir.\n\n" +
  "Enquanto isso, o que você inserir fica guardado neste navegador e é " +
  "enviado quando a conexão voltar.";

// Ícone de status do componente nativo (verde: conectado; vermelho: sem
// conexão). Clicando: conectado, abre as configurações; sem conexão, avisa.
export function NativeStatus() {
  const status = useNativeStatus();

  const open = async () => {
    // Confere na hora: o status mostrado pode ser de uma chamada antiga.
    if (!(await ping())) {
      showMessage(labels.offline, offlineSteps);
      return;
    }

    let current;
    try {
      current = await configuracao.get();
    } catch (error) {
      showError(error);
      return;
    }

    showEntry({
      title: "Configurações do componente nativo",
      fields: [
        { name: "data", label: "Pasta de dados", value: current.data },
        { name: "user", label: "Usuário", value: current.user },
        {
          name: "port",
          label: "Porta",
          type: "number",
          value: String(current.port),
        },
      ],
      onSubmit: async (values) => {
        const port = Number(values.port);
        await configuracao.set({ data: values.data, user: values.user, port });

        // A porta nova só vale quando o componente reiniciar; o site passa a
        // usá-la já, para encontrá-lo quando ele voltar.
        if (port !== current.port) {
          setPort(port);
          showMessage(
            "Porta alterada",
            `A porta ${port} passa a valer quando o componente nativo for reiniciado.`,
          );
        }
      },
    });
  };

  return (
    <button
      type="button"
      class={[
        "flex items-center",
        {
          "text-green-400": status() === "online",
          "text-red-400": status() === "offline",
          "text-slate-400": status() === "unknown",
        },
      ]}
      title={labels[status()]}
      aria-label={labels[status()]}
      onClick={open}
    >
      <DnsIcon />
    </button>
  );
}
