#include "log.h"
#include "platform/platform.h"
#include "platform/sys_tray.h"
#include "server_app.h"
#include "server_config.h"
#include "setup.h"

#include <cstdlib>
#include <string>
#include <string_view>

namespace
{
  constexpr const char* APP_NAME = "Secretaria Virtual";

  // Menu da bandeja "Mudar Pasta de Dados...": escolhe a pasta na janela do
  // Windows e grava na configuracao. Vale na hora, sem reiniciar.
  void change_data_dir()
  {
    ServerConfig& config = ServerConfig::get_instance();
    log_info("Mudar pasta de dados: abrindo a selecao de pastas.");

    fs::path chosen;
    long error = 0;
    // Abre na pasta escolhida da ultima vez (a dos dados e a SecretariaVirtual dentro dela).
    if (!pick_folder("Escolha a pasta de dados", config.data_dir().parent_path(), chosen, error))
    {
      if (error == 0)
      {
        log_info("Mudar pasta de dados: cancelado.");
        return;
      }
      const std::string why = system_error_message(error);
      log_error("Mudar pasta de dados: falha ao abrir a selecao de pastas: " + why);
      show_message(APP_NAME, "Não foi possível abrir a seleção de pastas: " + why, true);
      return;
    }

    log_info("Mudar pasta de dados: escolhida " + quoted(chosen) + ".");
    const ServerConfig::Error err = config.update(chosen, config.port(), config.user());
    if (err != ServerConfig::Error::None)
    {
      // update() ja registra a alteracao que deu certo; a recusa e registrada aqui.
      const std::string why = ServerConfig::error_message(err);
      log_error("Mudar pasta de dados: recusada " + quoted(chosen) + ": " + why);
      show_message(APP_NAME, "A pasta de dados não foi alterada.\n\n" + why, true);
      return;
    }

    show_message(APP_NAME, "Pasta de dados alterada para:\n" + config.data_dir().u8string(), false);
  }
}  // namespace

// Argumentos:
//   --no-install      roda sem se instalar (usado pelos testes automatizados)
//   --console         abre a janela do log
//   --port N          usa a porta N em vez da configurada (nao grava no config.json)
//   --uninstall       desinstala, sem perguntar (comando de "Programas e Recursos")
//   --log-viewer PID  uso interno: e a janela do log do processo PID
int main(int argc, char* argv[])
{
  bool install = true;
  bool console = false;
  bool uninstall = false;
  int port_arg = 0;

  for (int i = 1; i < argc; ++i)
  {
    const std::string_view arg = argv[i];
    if (arg == "--no-install") install = false;
    else if (arg == "--console") console = true;
    else if (arg == "--uninstall") uninstall = true;
    else if (arg == "--port" && i + 1 < argc) port_arg = std::atoi(argv[++i]);
    else if (arg == "--log-viewer" && i + 1 < argc)
      return run_log_window(log_file(), std::strtoul(argv[i + 1], nullptr, 10));
  }

  if (uninstall)
  {
    // A instancia da bandeja prende o executavel: encerra antes.
    if (!SysTray::close_running() || !Setup().uninstall())
    {
      show_message(APP_NAME, "Não foi possível desinstalar. Veja o log em:\n" + log_file().u8string(), true);
      return 1;
    }
    return 0;
  }

  // Antes do primeiro log: a janela mostra o fim do log.txt e segue dali.
  if (console && !show_log_window()) console = false;

  fs::path exe;
  get_executable_path(exe);
  log_info("Iniciado: versao " NAT_COMP_VERSION ", " + quoted(exe));

  if (port_arg <= 0 || port_arg > 65535) port_arg = 0;   // invalida: ignorada
  const int port = port_arg ? port_arg : ServerConfig::get_instance().port();

  if (install) Setup().install();

  ServerApp server;
  if (!server.start(port))
  {
    log_error("Encerrado: o servidor nao iniciou.");
    return 1;
  }

  log_info("Usuario: " + ServerConfig::get_instance().user() + ". Use o icone da bandeja para reiniciar ou encerrar.");

  const SysTray::Action action = SysTray::run(ServerConfig::get_instance().file(), change_data_dir);

  server.stop();   // libera a porta antes de a nova instancia subir
  if (action == SysTray::Action::Restart)
  {
    log_info("Reiniciando.");
    // A nova instancia mantem a janela do log e o --port como estavam.
    std::string args = console ? "--console" : "";
    if (port_arg) args += " --port " + std::to_string(port_arg);
    if (!start_new_instance(args))
      log_error("Falha ao iniciar a nova instancia.");
  }
  else
    log_info("Encerrado pelo usuario.");

  return 0;
}
