import DnsIcon from "~/assets/dns.svg";
import { showMessage } from "~/components/ui/dialogs/MessageDialog";
import { getPort, ping } from "~/lib/api";
import { useNativeStatus } from "~/stores/native";

const labels = {
  online: "Componente nativo conectado",
  offline: "Componente nativo sem conexão",
  unknown: "Verificando o componente nativo...",
};

const onlineText = () =>
  `O componente nativo está respondendo na porta ${getPort()}.\n\n` +
  "Para mudar a pasta de dados, clique no ícone da Secretaria Virtual perto " +
  'do relógio do Windows e escolha "Mudar Pasta de Dados...".';

const offlineText =
  "Para voltar a gravar nos arquivos:\n\n" +
  "1. Procure o ícone da Secretaria Virtual perto do relógio do Windows. " +
  'Se ele estiver lá, clique nele e escolha "Reiniciar".\n' +
  "2. Se o ícone não aparecer, abra a Secretaria Virtual de novo. Ela " +
  "também inicia sozinha quando o computador é ligado.\n" +
  "3. Clique de novo neste ícone para conferir.\n\n" +
  "Enquanto isso, o que você inserir fica guardado neste navegador e é " +
  "enviado quando a conexão voltar.";

// Ícone de status do componente nativo (verde: conectado; vermelho: sem
// conexão). Clicando, confere na hora e mostra uma mensagem.
export function NativeStatus() {
  const status = useNativeStatus();

  const open = async () => {
    if (await ping()) showMessage(labels.online, onlineText());
    else showMessage(labels.offline, offlineText);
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
