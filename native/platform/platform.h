#pragma once

// ----------------------------------------------------------------------------
// Interface comum das plataformas.
//
// O codigo fora de native/platform/ so conhece estas declaracoes (e o
// locked_file.h). Cada plataforma fornece a implementacao em
// native/platform/<plataforma>/, escolhida pelo CMake.
// ----------------------------------------------------------------------------

#include <filesystem>
#include <string>
#include <string_view>

namespace fs = std::filesystem;

// ----------------------------------------------------------------------------
// Conversao de texto
// ----------------------------------------------------------------------------

// UTF-8 -> UTF-16 (caminhos do Windows). Falha se o UTF-8 for invalido.
bool utf8_to_wide(std::string_view in, std::wstring& out);

// UTF-16 -> UTF-8.
bool wide_to_utf8(std::wstring_view in, std::string& out);

// Texto em uma pagina de codigo (ex.: 1252, o "ANSI" do Excel pt-BR) -> UTF-8.
bool codepage_to_utf8(std::string_view in, unsigned codepage, std::string& out);

// ----------------------------------------------------------------------------
// Pastas do app
// ----------------------------------------------------------------------------

// Pasta onde o executavel e instalado. Vazio se nao for possivel descobrir.
fs::path get_install_dir();

// Pasta padrao dos dados (CSV/Excel) do usuario. Vazio se nao for possivel descobrir.
fs::path get_default_data_dir();

// Pasta do usuario corrente (ex.: C:\Users\Ana). Vazio se nao for possivel descobrir.
fs::path get_user_dir();

// true se o caminho fica numa pasta de rede (\\servidor\pasta ou unidade mapeada).
bool is_network_path(const fs::path& path);

// ----------------------------------------------------------------------------
// Executavel e inicializacao automatica
// ----------------------------------------------------------------------------

// Caminho do executavel em execucao. Falha (false) se nao for possivel descobrir.
bool get_executable_path(fs::path& out);

// Nome do arquivo executavel instalado.
const fs::path& executable_name();

// Registra o executavel para iniciar com o sistema do usuario atual.
// Em caso de falha, "error" recebe o codigo do sistema.
bool enable_autostart(const fs::path& exe, long& error);

// Remove o registro. Nao e erro se ele ja nao existir.
bool disable_autostart(long& error);

// Registra o app na lista de programas instalados do sistema, para o usuario
// atual, com o comando "exe --uninstall" para desinstalar. Plataformas sem
// essa lista nao fazem nada. Em caso de falha, "error" recebe o codigo do sistema.
bool enable_uninstall_entry(const fs::path& exe, long& error);

// Remove o app da lista. Nao e erro se ele ja nao estiver la.
bool disable_uninstall_entry(long& error);

// Apaga a pasta "dir" (e tudo dentro) depois que este processo encerrar: no
// Windows o executavel em uso nao pode ser apagado. Nao espera; false se nao
// conseguir iniciar a remocao.
bool remove_dir_after_exit(const fs::path& dir);

// Inicia uma nova instancia do executavel, com os argumentos dados (ASCII).
bool start_new_instance(const std::string& args = "");

// ----------------------------------------------------------------------------
// Janela do log ("prompt")
// ----------------------------------------------------------------------------

// Abre a janela do log: uma nova instancia do executavel, so de visualizacao
// (--log-viewer), que mostra log_file ao vivo. Fechar essa janela nao encerra
// o app; ela fecha sozinha quando o app encerra.
bool show_log_window();

// O lado da visualizacao: cria o console, mostra o fim de log_file e segue o
// arquivo ate o processo parent_pid encerrar. Devolve o codigo de saida.
int run_log_window(const fs::path& log_file, unsigned long parent_pid);

// ----------------------------------------------------------------------------
// Janelas do sistema
// ----------------------------------------------------------------------------

// Janela "Selecionar pasta" do sistema, abrindo em "start" (se existir).
// false se o usuario cancelar (error = 0) ou se falhar (error = codigo).
bool pick_folder(const std::string& title, const fs::path& start, fs::path& out, long& error);

// Caixa de mensagem com um botao OK. Textos em UTF-8.
void show_message(const std::string& title, const std::string& text, bool is_error);

// Descricao de um codigo de erro do sistema, em UTF-8 (ex.: "Acesso negado.").
std::string system_error_message(long code);
