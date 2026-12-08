#pragma once

#include <filesystem>
#include <functional>

namespace fs = std::filesystem;

// Icone na bandeja do sistema. Cada plataforma implementa em
// native/platform/<plataforma>/sys_tray.cpp.
class SysTray
{
public:
  enum class Action { Restart, Exit };

  // Mostra o icone e atende o menu ate o usuario escolher Reiniciar ou
  // Encerrar. "Abrir Configuracao..." abre config_file no Bloco de Notas;
  // "Mudar Pasta de Dados..." chama change_data_dir.
  static Action run(const fs::path& config_file, const std::function<void()>& change_data_dir);

  // Encerra as instancias do app abertas na bandeja (do usuario atual).
  // false se alguma continuar rodando.
  static bool close_running();
};
