#include "locked_file.h"
#include "log.h"
#include "utils.h"

#include <algorithm>
#include <chrono>
#include <thread>

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>

namespace
{
  constexpr auto LOCK_RETRY = std::chrono::milliseconds(50);
  constexpr auto SWAP_RETRY = std::chrono::milliseconds(1);
  constexpr DWORD IO_CHUNK = 1u << 20;

  FileStatus status_from_error(DWORD err)
  {
    switch (err)
    {
      case ERROR_FILE_NOT_FOUND:
      case ERROR_PATH_NOT_FOUND:
        return FileStatus::NotFound;

      case ERROR_SHARING_VIOLATION:   // aberto por outro programa
      case ERROR_LOCK_VIOLATION:
      case ERROR_ACCESS_DENIED:       // sem permissao ou sendo apagado
        return FileStatus::Locked;

      default:
        return FileStatus::IoError;
    }
  }

  // Temporario do write_all(): "<arquivo>.tmp", na mesma pasta.
  fs::path tmp_of(const fs::path& path)
  {
    fs::path tmp = path;
    tmp += ".tmp";
    return tmp;
  }

  // true se outro write_all() esta trocando o arquivo. Durante a troca o
  // arquivo some por um instante, mas o .tmp ainda existe.
  bool is_swapping(const fs::path& path)
  {
    return GetFileAttributesW(tmp_of(path).c_str()) != INVALID_FILE_ATTRIBUTES;
  }
}  // namespace

FileStatus LockedFile::open(const fs::path& path, OpenMode mode, unsigned timeout_ms)
{
  close();

  const bool create = mode == OpenMode::CreateIfMissing;
  const bool read_only = mode == OpenMode::ReadOnly;
  if (create && !ensure_parent_dir(path)) return FileStatus::IoError;

  // Trava: sem FILE_SHARE_WRITE, ninguem mais abre para gravar enquanto este
  // handle estiver aberto, e a abertura falha se outro programa ja estiver com
  // o arquivo aberto para escrita. FILE_SHARE_DELETE deixa write_all() trocar
  // o arquivo por ReplaceFileW mesmo com leitores abertos.
  //
  // So leitura: compartilha tudo, entao nao trava nem e travado por ninguem
  // (so por quem negar leitura).
  const DWORD access = read_only ? GENERIC_READ : GENERIC_READ | GENERIC_WRITE | DELETE;
  const DWORD share  = read_only ? FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE
                                 : FILE_SHARE_READ | FILE_SHARE_DELETE;

  const auto deadline =
    std::chrono::steady_clock::now() + std::chrono::milliseconds(timeout_ms);

  // Arquivo que "nao existe" so e aceito apos duas tentativas seguidas sem
  // troca em andamento: a primeira pode ter caido no fim de uma troca.
  bool missing_once = false;

  for (;;)
  {
    HANDLE h = CreateFileW(path.c_str(), access, share, nullptr, OPEN_EXISTING,
                           FILE_ATTRIBUTE_NORMAL, nullptr);
    FileStatus st = h != INVALID_HANDLE_VALUE ? FileStatus::Ok : status_from_error(GetLastError());
    bool created = false;

    // No meio de uma troca: espera, em vez de responder que a tabela nao
    // existe ou de criar uma tabela vazia no lugar dela.
    const bool swapping = st == FileStatus::NotFound && is_swapping(path);

    if (st == FileStatus::NotFound && !swapping && create && missing_once)
    {
      // CREATE_NEW: se outro criou no meio tempo, falha e tenta de novo.
      h = CreateFileW(path.c_str(), access, share, nullptr, CREATE_NEW,
                      FILE_ATTRIBUTE_NORMAL, nullptr);
      if (h != INVALID_HANDLE_VALUE)
      {
        st = FileStatus::Ok;
        created = true;
      }
      else if (GetLastError() == ERROR_FILE_EXISTS)
        continue;
      else
        st = status_from_error(GetLastError());
    }

    if (st == FileStatus::Ok)
    {
      m_handle = h;
      m_path = path;
      m_created = created;
      m_read_only = read_only;
      return FileStatus::Ok;
    }

    if (st == FileStatus::NotFound && !swapping)
    {
      if (missing_once) return st;
      missing_once = true;
      continue;
    }
    missing_once = false;

    if ((st != FileStatus::Locked && !swapping) || std::chrono::steady_clock::now() >= deadline)
      return st;

    std::this_thread::sleep_for(swapping ? SWAP_RETRY : LOCK_RETRY);
  }
}

void LockedFile::close()
{
  if (m_handle) CloseHandle(static_cast<HANDLE>(m_handle));
  m_handle = nullptr;
  m_path.clear();
  m_created = false;
  m_read_only = false;
}

FileStatus LockedFile::read_all(std::string& out, std::size_t max_size)
{
  out.clear();
  if (!m_handle) return FileStatus::IoError;
  HANDLE h = static_cast<HANDLE>(m_handle);

  LARGE_INTEGER size;
  LARGE_INTEGER zero{};
  if (!GetFileSizeEx(h, &size) || !SetFilePointerEx(h, zero, nullptr, FILE_BEGIN))
    return status_from_error(GetLastError());
  if (static_cast<unsigned long long>(size.QuadPart) > max_size) return FileStatus::IoError;

  out.resize(static_cast<std::size_t>(size.QuadPart));
  std::size_t done = 0;
  while (done < out.size())
  {
    DWORD got = 0;
    const DWORD want = static_cast<DWORD>(std::min<std::size_t>(out.size() - done, IO_CHUNK));
    if (!ReadFile(h, out.data() + done, want, &got, nullptr))
    {
      const DWORD err = GetLastError();
      out.clear();
      return status_from_error(err);
    }
    if (got == 0) break;
    done += got;
  }
  out.resize(done);
  return FileStatus::Ok;
}

FileStatus LockedFile::write_all(std::string_view data)
{
  if (!m_handle || m_read_only) return FileStatus::IoError;

  // Grava tudo no temporario, na mesma pasta (a troca nao pode mudar de disco).
  // Quem grava esta tabela tem a trava, entao o nome fixo nao colide.
  const fs::path tmp = tmp_of(m_path);

  HANDLE h = CreateFileW(tmp.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS,
                         FILE_ATTRIBUTE_NORMAL, nullptr);
  if (h == INVALID_HANDLE_VALUE) return status_from_error(GetLastError());

  bool ok = true;
  for (std::size_t done = 0; ok && done < data.size();)
  {
    DWORD put = 0;
    const DWORD want = static_cast<DWORD>(std::min<std::size_t>(data.size() - done, IO_CHUNK));
    ok = WriteFile(h, data.data() + done, want, &put, nullptr) && put > 0;
    done += put;
  }
  ok = ok && FlushFileBuffers(h);   // no disco antes de virar o arquivo oficial
  DWORD err = GetLastError();
  CloseHandle(h);

  // Troca: quem abrir depois ve o novo; quem ja estava lendo segue no antigo.
  // ReplaceFileW mantem atributos e permissoes do original.
  if (ok)
  {
    ok = ReplaceFileW(m_path.c_str(), tmp.c_str(), nullptr,
                      REPLACEFILE_IGNORE_MERGE_ERRORS, nullptr, nullptr);
    err = GetLastError();

    // Sem copia de seguranca, esse erro quer dizer que o original ja saiu e o
    // temporario nao chegou ao lugar: termina a troca a mao.
    if (!ok && err == ERROR_UNABLE_TO_MOVE_REPLACEMENT)
    {
      ok = MoveFileExW(tmp.c_str(), m_path.c_str(),
                       MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH);
      if (!ok)
      {
        // O conteudo novo so existe no .tmp: nao apaga.
        err = GetLastError();
        log_error("Falha ao trocar " + quoted(m_path) + "; o conteudo novo ficou em " + quoted(tmp) + ".");
        return status_from_error(err);
      }
    }
  }

  if (!ok)
  {
    DeleteFileW(tmp.c_str());   // nao deixa lixo para tras
    return status_from_error(err);
  }
  return FileStatus::Ok;
}

FileStatus LockedFile::remove()
{
  if (!m_handle || m_read_only) return FileStatus::IoError;

  // Marca para apagar; o Windows apaga ao fechar o handle.
  FILE_DISPOSITION_INFO info{};
  info.DeleteFile = TRUE;
  const BOOL ok = SetFileInformationByHandle(
    static_cast<HANDLE>(m_handle), FileDispositionInfo, &info, sizeof(info));
  const DWORD err = GetLastError();

  close();
  return ok ? FileStatus::Ok : status_from_error(err);
}
