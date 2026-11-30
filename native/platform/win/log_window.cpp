// Janela do log ("prompt"), em um processo separado (platform.h).
//
// O Windows encerra o processo quando a janela de console dele e fechada, sem
// como impedir. Por isso o log aparece numa outra instancia do executavel
// (--log-viewer), que so le o log.txt: fechar a janela encerra so ela.

#include "platform/platform.h"

#include <string>

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>

namespace
{
  constexpr DWORD POLL_MS = 250;
  constexpr unsigned long long TAIL_BYTES = 16 * 1024;   // ao abrir: so o fim do log

  // Le de "offset" ate o fim. Abre a cada vez, compartilhando tudo: o app
  // continua gravando no arquivo.
  bool read_from(const fs::path& file, unsigned long long offset, std::string& out,
                 unsigned long long& size)
  {
    out.clear();
    HANDLE h = CreateFileW(file.c_str(), GENERIC_READ,
                           FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                           nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (h == INVALID_HANDLE_VALUE) return false;

    LARGE_INTEGER sz{};
    bool ok = GetFileSizeEx(h, &sz) != 0;
    size = static_cast<unsigned long long>(sz.QuadPart);
    if (ok && size > offset)
    {
      LARGE_INTEGER pos{};
      pos.QuadPart = static_cast<LONGLONG>(offset);
      out.resize(static_cast<size_t>(size - offset));
      DWORD got = 0;
      ok = SetFilePointerEx(h, pos, nullptr, FILE_BEGIN) &&
           ReadFile(h, out.data(), static_cast<DWORD>(out.size()), &got, nullptr);
      out.resize(ok ? got : 0);
    }
    CloseHandle(h);
    return ok;
  }

  void print(HANDLE console, const std::string& utf8)
  {
    std::wstring text;
    if (!utf8_to_wide(utf8, text)) text.assign(utf8.begin(), utf8.end());

    // O console do Windows quer "\r\n".
    std::wstring crlf;
    for (wchar_t c : text)
    {
      if (c == L'\n') crlf += L'\r';
      crlf += c;
    }
    DWORD written = 0;
    WriteConsoleW(console, crlf.c_str(), static_cast<DWORD>(crlf.size()), &written, nullptr);
  }
}  // namespace

bool show_log_window()
{
  return start_new_instance("--log-viewer " + std::to_string(GetCurrentProcessId()));
}

int run_log_window(const fs::path& log_file, unsigned long parent_pid)
{
  // Fecha sozinha quando o app encerra (inclusive ao reiniciar: a nova
  // instancia abre a sua janela). App que ja saiu: nem abre.
  HANDLE parent = OpenProcess(SYNCHRONIZE, FALSE, parent_pid);
  if (!parent) return 1;

  if (!AllocConsole())
  {
    CloseHandle(parent);
    return 1;
  }
  SetConsoleTitleW(L"Secretaria Virtual - log");
  HANDLE console = GetStdHandle(STD_OUTPUT_HANDLE);

  // Comeca pelo fim do arquivo, a partir de uma linha inteira.
  unsigned long long offset = 0, size = 0;
  std::string chunk;
  if (read_from(log_file, 0, chunk, size) && size > TAIL_BYTES)
  {
    offset = size - TAIL_BYTES;
    if (read_from(log_file, offset, chunk, size))
    {
      const size_t nl = chunk.find('\n');
      if (nl != std::string::npos) offset += nl + 1;
    }
  }

  for (bool running = true; running;)
  {
    // Le antes de conferir o app: as ultimas linhas dele tambem aparecem.
    running = WaitForSingleObject(parent, POLL_MS) != WAIT_OBJECT_0;

    if (read_from(log_file, offset, chunk, size))
    {
      if (size < offset) offset = 0;   // arquivo apagado ou recriado: recomeca

      // So linhas completas: a ultima pode estar sendo gravada.
      const size_t end = chunk.rfind('\n');
      if (end != std::string::npos)
      {
        print(console, chunk.substr(0, end + 1));
        offset += end + 1;
      }
    }
  }

  CloseHandle(parent);
  return 0;
}
