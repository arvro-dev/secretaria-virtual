// Janelas do sistema: selecao de pasta e caixa de mensagem (platform.h).

#include "platform/platform.h"

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <shobjidl.h>

namespace
{
  // Libera um ponteiro COM ao sair do escopo.
  template <typename T>
  struct ComPtr
  {
    T* p = nullptr;
    ~ComPtr() { if (p) p->Release(); }
  };
}  // namespace

bool pick_folder(const std::string& title, const fs::path& start, fs::path& out, long& error)
{
  error = 0;

  const HRESULT init = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  const bool must_uninit = SUCCEEDED(init);   // S_FALSE tambem pede CoUninitialize

  bool ok = false;
  {
    // IFileOpenDialog com FOS_PICKFOLDERS: a janela moderna de pasta (Vista+).
    ComPtr<IFileOpenDialog> dlg;
    HRESULT hr = CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_INPROC_SERVER,
                                  IID_PPV_ARGS(&dlg.p));
    if (SUCCEEDED(hr))
    {
      FILEOPENDIALOGOPTIONS opts = 0;
      dlg.p->GetOptions(&opts);
      dlg.p->SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);

      std::wstring wtitle;
      if (utf8_to_wide(title, wtitle)) dlg.p->SetTitle(wtitle.c_str());

      ComPtr<IShellItem> folder;
      std::error_code ec;
      if (!start.empty() && fs::is_directory(start, ec) &&
          SUCCEEDED(SHCreateItemFromParsingName(start.c_str(), nullptr, IID_PPV_ARGS(&folder.p))))
        dlg.p->SetFolder(folder.p);

      hr = dlg.p->Show(nullptr);
      if (SUCCEEDED(hr))
      {
        ComPtr<IShellItem> item;
        PWSTR path = nullptr;
        hr = dlg.p->GetResult(&item.p);
        if (SUCCEEDED(hr)) hr = item.p->GetDisplayName(SIGDN_FILESYSPATH, &path);
        if (SUCCEEDED(hr))
        {
          out = path;
          ok = true;
        }
        if (path) CoTaskMemFree(path);
      }
    }

    // Cancelar nao e erro.
    if (!ok && hr != HRESULT_FROM_WIN32(ERROR_CANCELLED)) error = HRESULT_CODE(hr) ? HRESULT_CODE(hr) : hr;
  }

  if (must_uninit) CoUninitialize();
  return ok;
}

void show_message(const std::string& title, const std::string& text, bool is_error)
{
  std::wstring wtitle, wtext;
  utf8_to_wide(title, wtitle);
  utf8_to_wide(text, wtext);
  MessageBoxW(nullptr, wtext.c_str(), wtitle.c_str(),
              MB_OK | MB_SETFOREGROUND | (is_error ? MB_ICONERROR : MB_ICONINFORMATION));
}
