#include "server_routes.h"
#include "server_config.h"
#include "db.h"
#include "log.h"
#include "utils.h"

#include <cstdlib>
#include <string>
#include <string_view>
#include <vector>

#include <rapidjson/document.h>
#include <rapidjson/stringbuffer.h>
#include <rapidjson/writer.h>

namespace json = rapidjson;

namespace
{
  // Resposta de erro: {"err": "<mensagem>"}.
  void send_error(httplib::Response& res, int status, const std::string& message)
  {
    json::StringBuffer buf;
    json::Writer<json::StringBuffer> writer(buf);
    writer.StartObject();
    writer.Key("err");
    writer.String(message);
    writer.EndObject();

    res.status = status;
    res.set_content(buf.GetString(), buf.GetSize(), "application/json");
  }

  void send_db_error(httplib::Response& res, DbStatus st)
  {
    int status = 500;
    switch (st)
    {
      case DbStatus::InvalidName:
      case DbStatus::InvalidColumns:
      case DbStatus::UnknownColumn:
      case DbStatus::Formula:        status = 400; break;
      case DbStatus::NotFound:
      case DbStatus::RowNotFound:    status = 404; break;
      case DbStatus::Locked:         status = 423; break;
      default:                       break;
    }
    send_error(res, status, db_status_message(st));
  }

  // "PASTA/NOME" (UTF-8) -> <pasta de dados>/PASTA/NOME.csv
  // relative_path(): "/PASTA/NOME" (ou "C:/PASTA/NOME") tambem fica dentro da
  // pasta de dados. Sem isso o operador / trocaria a pasta de dados pelo
  // caminho absoluto, e a tabela seria recusada.
  fs::path data_path(const std::string& name)
  {
    return ServerConfig::get_instance().data_dir() / fs::u8path(name).relative_path();
  }

  fs::path table_path(const std::string& table)
  {
    return data_path(table) += ".csv";
  }

  // Le o corpo JSON (um objeto). Em erro, ja responde 400.
  bool parse_json(const httplib::Request& req, httplib::Response& res, json::Document& body)
  {
    body.Parse<json::kParseValidateEncodingFlag>(req.body.c_str(), req.body.size());   // recusa texto que nao e UTF-8
    if (body.HasParseError() || !body.IsObject())
    {
      send_error(res, 400, "O corpo da requisicao nao e um JSON valido.");
      return false;
    }
    return true;
  }

  // Le o corpo JSON e o caminho da tabela ("table"). Em erro, ja responde 400.
  bool parse_body(const httplib::Request& req, httplib::Response& res,
                  json::Document& body, fs::path& path)
  {
    if (!parse_json(req, res, body)) return false;

    if (!body.HasMember("table") || !body["table"].IsString() || body["table"].GetStringLength() == 0)
    {
      send_error(res, 400, "Informe \"table\".");
      return false;
    }

    path = table_path(body["table"].GetString());
    return true;
  }

  // body["row"] = {"coluna": "valor", ...} -> Row (sem o ID). Em erro, ja responde 400.
  bool parse_row(const json::Document& body, httplib::Response& res, Row& row)
  {
    const char* key = "row";
    const auto it = body.FindMember(key);
    bool ok = it != body.MemberEnd() && it->value.IsObject();

    if (ok)
      for (auto f = it->value.MemberBegin(); f != it->value.MemberEnd(); ++f)   // GetObject() e macro do windows.h
      {
        if (!f->value.IsString()) { ok = false; break; }
        row.emplace_back(f->name.GetString(), f->value.GetString());
      }

    if (!ok) send_error(res, 400, std::string("\"") + key + "\" deve ser um objeto com valores de texto.");
    return ok;
  }

  // body["id"] = numero inteiro. Em erro, ja responde 400.
  bool parse_id(const json::Document& body, httplib::Response& res, long long& id)
  {
    const auto it = body.FindMember("id");
    const bool ok = it != body.MemberEnd() && it->value.IsInt64();
    if (ok) id = it->value.GetInt64();
    else send_error(res, 400, "\"id\" deve ser um numero inteiro.");
    return ok;
  }

  // --------------------------------------------------------------------------
  // Teste
  // --------------------------------------------------------------------------

  void ping(const httplib::Request&, httplib::Response& res)
  {
    res.set_content("pong", "text/plain");
  }

  // --------------------------------------------------------------------------
  // Dados
  // --------------------------------------------------------------------------

  // GET /api/dados?table=PASTA/NOME          -> todas as linhas
  // GET /api/dados?table=PASTA/NOME&id=7     -> as linhas com o ID 7 (404 se nenhuma)
  void get_data(const httplib::Request& req, httplib::Response& res)
  {
    const std::string name = req.get_param_value("table");
    if (name.empty()) return send_error(res, 400, "Informe \"table\".");

    CsvTable table;
    const DbStatus st = DB::read(table_path(name), table);
    if (st != DbStatus::Ok) return send_db_error(res, st);

    if (req.has_param("id"))
    {
      long long id = 0;
      if (!DB::row_id({req.get_param_value("id")}, id))
        return send_error(res, 400, "\"id\" deve ser um numero inteiro.");

      std::vector<CsvRow> rows;
      for (CsvRow& r : table.rows)
      {
        long long n = 0;
        if (DB::row_id(r, n) && n == id) rows.push_back(std::move(r));
      }
      if (rows.empty()) return send_db_error(res, DbStatus::RowNotFound);
      table.rows = std::move(rows);
    }

    res.set_content(csv_to_json(table), "application/json");
  }

  // GET /api/dados/list?table=PASTA        -> ["NOME", ...] (tabelas da pasta)
  void list_data(const httplib::Request& req, httplib::Response& res)
  {
    const std::string name = req.get_param_value("table");
    if (name.empty()) return send_error(res, 400, "Informe \"table\".");

    std::vector<std::string> names;
    const DbStatus st = DB::list(data_path(name), names);
    if (st != DbStatus::Ok) return send_db_error(res, st);

    json::StringBuffer buf;
    json::Writer<json::StringBuffer> writer(buf);
    writer.StartArray();
    for (const std::string& n : names) writer.String(n);
    writer.EndArray();
    res.set_content(buf.GetString(), buf.GetSize(), "application/json");
  }

  // POST /api/dados  {"table": "...", "row": {...}}               -> 201 {"id": 8}
  void create_data(const httplib::Request& req, httplib::Response& res)
  {
    json::Document body;
    fs::path path;
    Row row;
    if (!parse_body(req, res, body, path) || !parse_row(body, res, row)) return;

    long long id = 0;
    const DbStatus st = DB::insert_val(path, row, id);
    if (st != DbStatus::Ok) return send_db_error(res, st);

    res.status = 201;
    res.set_content("{\"id\":" + std::to_string(id) + "}", "application/json");
  }

  // PUT /api/dados  {"table": "...", "id": 7, "row": {...}}       -> 204
  void update_data(const httplib::Request& req, httplib::Response& res)
  {
    json::Document body;
    fs::path path;
    long long id = 0;
    Row row;
    if (!parse_body(req, res, body, path) || !parse_id(body, res, id) || !parse_row(body, res, row)) return;

    const DbStatus st = DB::update_val(path, id, row);
    if (st != DbStatus::Ok) return send_db_error(res, st);

    res.status = 204;
  }

  // DELETE /api/dados  {"table": "...", "id": 7}            apaga as linhas com o ID
  //                    {"table": "...", "delete-all": true}  apaga a tabela inteira
  void delete_data(const httplib::Request& req, httplib::Response& res)
  {
    json::Document body;
    fs::path path;
    if (!parse_body(req, res, body, path)) return;

    const auto all = body.FindMember("delete-all");
    const bool delete_all = all != body.MemberEnd() && all->value.IsBool() && all->value.GetBool();

    DbStatus st;
    if (delete_all)
      st = DB::remove(path);
    else
    {
      long long id = 0;
      if (!parse_id(body, res, id)) return;
      st = DB::delete_val(path, id);
    }
    if (st != DbStatus::Ok) return send_db_error(res, st);

    res.status = 204;
  }

  // --------------------------------------------------------------------------
  // Imagens
  //
  // Uma imagem por src: "PASTA/NOME" -> <pasta de dados>/PASTA/NOME.<ext>,
  // com a extensao do formato detectado nos bytes (nao a que o usuario diz).
  // Arquivos simples, sem trava: gravados por utils (write_byte: .tmp e troca).
  // --------------------------------------------------------------------------

  constexpr size_t MAX_IMAGE_BYTES = 5u * 1024 * 1024;

  struct ImageType
  {
    const char* ext;
    const char* mime;
  };

  constexpr ImageType IMAGE_TYPES[] = {
    {".png",  "image/png"},
    {".jpg",  "image/jpeg"},
    {".gif",  "image/gif"},
    {".webp", "image/webp"},
  };

  // Formato pela assinatura do arquivo; nullptr se nao for uma imagem aceita.
  const ImageType* detect_image(std::string_view b)
  {
    auto starts = [&](size_t at, std::string_view sig) { return b.size() >= at + sig.size() && b.substr(at, sig.size()) == sig; };
    if (starts(0, "\x89PNG\r\n\x1a\n"))                   return &IMAGE_TYPES[0];
    if (starts(0, "\xFF\xD8\xFF"))                        return &IMAGE_TYPES[1];
    if (starts(0, "GIF87a") || starts(0, "GIF89a"))       return &IMAGE_TYPES[2];
    if (starts(0, "RIFF") && starts(8, "WEBP"))           return &IMAGE_TYPES[3];
    return nullptr;
  }

  // Base64 -> bytes. Aceita tambem um data URL ("data:image/png;base64,...",
  // o que o FileReader do navegador gera). false se nao for base64 valido.
  bool decode_base64(std::string_view in, std::string& out)
  {
    if (in.rfind("data:", 0) == 0)
    {
      const size_t comma = in.find(',');
      if (comma == std::string_view::npos) return false;
      in.remove_prefix(comma + 1);
    }
    while (!in.empty() && in.back() == '=') in.remove_suffix(1);

    out.clear();
    out.reserve(in.size() * 3 / 4);
    unsigned buf = 0;
    int bits = 0;
    for (const char c : in)
    {
      int v;
      if (c >= 'A' && c <= 'Z')      v = c - 'A';
      else if (c >= 'a' && c <= 'z') v = c - 'a' + 26;
      else if (c >= '0' && c <= '9') v = c - '0' + 52;
      else if (c == '+')             v = 62;
      else if (c == '/')             v = 63;
      else return false;

      buf = (buf << 6) | static_cast<unsigned>(v);
      bits += 6;
      if (bits >= 8)
      {
        bits -= 8;
        out.push_back(static_cast<char>((buf >> bits) & 0xFF));
      }
    }
    return true;
  }

  // "PASTA/NOME" -> <pasta de dados>/PASTA/NOME (ainda sem extensao).
  fs::path image_base(const std::string& src)
  {
    return ServerConfig::get_instance().data_dir() / fs::u8path(src).relative_path();
  }

  fs::path with_ext(fs::path base, const ImageType& type)
  {
    base += type.ext;
    return base;
  }

  // Imagem ja gravada para a src, em qualquer formato aceito.
  bool find_image(const fs::path& base, fs::path& path, const ImageType*& type)
  {
    std::error_code ec;
    for (const ImageType& t : IMAGE_TYPES)
      if (fs::is_regular_file(with_ext(base, t), ec))
      {
        path = with_ext(base, t);
        type = &t;
        return true;
      }
    return false;
  }

  // Le {"src": "...", "bytes": "<base64>"}. Em erro, ja responde.
  bool parse_image(const httplib::Request& req, httplib::Response& res,
                   fs::path& base, std::string& bytes, const ImageType*& type)
  {
    json::Document body;
    if (!parse_json(req, res, body)) return false;

    if (!body.HasMember("src") || !body["src"].IsString() || body["src"].GetStringLength() == 0)
    {
      send_error(res, 400, "Informe \"src\".");
      return false;
    }
    base = image_base(body["src"].GetString());
    if (!is_inside_data_dir(with_ext(base, IMAGE_TYPES[0])))
    {
      send_error(res, 400, db_status_message(DbStatus::InvalidName));
      return false;
    }

    const auto it = body.FindMember("bytes");
    if (it == body.MemberEnd() || !it->value.IsString() ||
        !decode_base64({it->value.GetString(), it->value.GetStringLength()}, bytes))
    {
      send_error(res, 400, "\"bytes\" deve ser a imagem em base64.");
      return false;
    }
    if (bytes.size() > MAX_IMAGE_BYTES)
    {
      send_error(res, 413, "A imagem passa de 5 MB.");
      return false;
    }

    type = detect_image(bytes);
    if (!type)
    {
      send_error(res, 400, "Envie uma imagem PNG, JPEG, GIF ou WebP.");
      return false;
    }
    return true;
  }

  // GET /api/imagem?src=PASTA/NOME          -> os bytes da imagem
  void get_image(const httplib::Request& req, httplib::Response& res)
  {
    const std::string src = req.get_param_value("src");
    if (src.empty()) return send_error(res, 400, "Informe \"src\".");

    const fs::path base = image_base(src);
    if (!is_inside_data_dir(with_ext(base, IMAGE_TYPES[0])))
      return send_error(res, 400, db_status_message(DbStatus::InvalidName));

    fs::path path;
    const ImageType* type = nullptr;
    if (!find_image(base, path, type)) return send_error(res, 404, "Imagem nao encontrada.");

    std::vector<char> data;
    if (!read_bytes(path, data)) return send_error(res, 500, db_status_message(DbStatus::IoError));

    res.set_content(data.data(), data.size(), type->mime);
  }

  // POST /api/imagem  {"src": "...", "bytes": "<base64>"}   cria -> 201
  void create_image(const httplib::Request& req, httplib::Response& res)
  {
    fs::path base, old;
    std::string bytes;
    const ImageType* type = nullptr;
    const ImageType* old_type = nullptr;
    if (!parse_image(req, res, base, bytes, type)) return;

    if (find_image(base, old, old_type)) return send_error(res, 409, "A imagem ja existe. Use PUT para trocar.");

    const fs::path path = with_ext(base, *type);
    if (!write_byte(path, bytes)) return send_error(res, 500, db_status_message(DbStatus::IoError));

    log_info("Imagem gravada: " + quoted(path));
    res.status = 201;
  }

  // PUT /api/imagem  {"src": "...", "bytes": "<base64>"}    troca -> 204
  void update_image(const httplib::Request& req, httplib::Response& res)
  {
    fs::path base, old;
    std::string bytes;
    const ImageType* type = nullptr;
    const ImageType* old_type = nullptr;
    if (!parse_image(req, res, base, bytes, type)) return;

    if (!find_image(base, old, old_type)) return send_error(res, 404, "Imagem nao encontrada.");

    const fs::path path = with_ext(base, *type);
    if (!write_byte(path, bytes)) return send_error(res, 500, db_status_message(DbStatus::IoError));

    // Mudou de formato (ex.: .png -> .jpg): uma imagem so por src.
    if (old_type != type) erase(old);

    log_info("Imagem substituida: " + quoted(path));
    res.status = 204;
  }

  /*
  Rotas de configuracao desativadas: a pasta de dados agora muda pelo menu
  da bandeja ("Mudar Pasta de Dados...", ver main.cpp), e a porta e o
  usuario pelo "Abrir Configuracao...".

  // --------------------------------------------------------------------------
  // Configuracao
  // --------------------------------------------------------------------------

  // {"data": "...", "port": 8080, "user": "..."}
  void send_config(httplib::Response& res)
  {
    const ServerConfig& config = ServerConfig::get_instance();

    json::StringBuffer buf;
    json::Writer<json::StringBuffer> writer(buf);
    writer.StartObject();
    writer.Key("data");
    writer.String(config.data_dir().u8string());
    writer.Key("port");
    writer.Int(config.port());
    writer.Key("user");
    writer.String(config.user());
    writer.EndObject();

    res.set_content(buf.GetString(), buf.GetSize(), "application/json");
  }

  // GET /api/configuracao
  void get_config(const httplib::Request&, httplib::Response& res)
  {
    send_config(res);
  }

  // POST /api/configuracao  {"data": "...", "port": 8080, "user": "..."}
  // Cada chave e opcional: a que faltar mantem o valor atual. A validacao e a
  // gravacao ficam na ServerConfig; aqui so se le o JSON.
  void post_config(const httplib::Request& req, httplib::Response& res)
  {
    json::Document body;
    if (!parse_json(req, res, body)) return;

    ServerConfig& config = ServerConfig::get_instance();
    fs::path data_dir = config.data_dir();
    int port = config.port();
    std::string user = config.user();

    // Tipo errado vira valor vazio/zero, que a ServerConfig recusa.
    if (const auto it = body.FindMember("data"); it != body.MemberEnd())
      data_dir = it->value.IsString() ? fs::u8path(it->value.GetString()) : fs::path();

    if (const auto it = body.FindMember("port"); it != body.MemberEnd())
      port = it->value.IsInt()    ? it->value.GetInt()
           : it->value.IsString() ? std::atoi(it->value.GetString())   // aceita "8080"
           : 0;

    if (const auto it = body.FindMember("user"); it != body.MemberEnd())
      user = it->value.IsString() ? it->value.GetString() : "";

    const ServerConfig::Error err = config.update(data_dir, port, user);
    if (err == ServerConfig::Error::SaveFailed) return send_error(res, 500, ServerConfig::error_message(err));
    if (err != ServerConfig::Error::None)       return send_error(res, 400, ServerConfig::error_message(err));

    send_config(res);
  }
  */
}  // namespace

void register_routes(httplib::Server& svr)
{
  svr.Get("/api/ping", ping);

  svr.Get("/api/dados", get_data);
  svr.Get("/api/dados/list", list_data);
  svr.Post("/api/dados", create_data);
  svr.Put ("/api/dados", update_data);
  svr.Delete("/api/dados", delete_data);

  svr.Get("/api/imagem", get_image);
  svr.Post("/api/imagem", create_image);
  svr.Put ("/api/imagem", update_image);

  // Desativadas (ver acima):
  // svr.Get("/api/configuracao", get_config);
  // svr.Post("/api/configuracao", post_config);
}
