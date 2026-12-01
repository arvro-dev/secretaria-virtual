#include "db.h"
#include "log.h"
#include "utils.h"

#include <algorithm>
#include <cerrno>
#include <cstdlib>
#include <string_view>

namespace
{
  constexpr unsigned LOCK_TIMEOUT_MS = 3000;

  DbStatus from_csv(CsvStatus st)
  {
    switch (st)
    {
      case CsvStatus::Ok:        return DbStatus::Ok;
      case CsvStatus::NotFound:  return DbStatus::NotFound;
      case CsvStatus::Locked:    return DbStatus::Locked;
      case CsvStatus::BadFormat: return DbStatus::BadFormat;
      case CsvStatus::IoError:   break;
    }
    return DbStatus::IoError;
  }

  // Texto que o Excel trataria como formula ao abrir o .csv: comeca, depois de
  // espacos, com = + - @ ou com tab/CR. Formulas podem rodar comandos ou mandar
  // dados para fora, entao nunca sao gravadas.
  bool is_formula(std::string_view text)
  {
    const size_t i = text.find_first_not_of(' ');
    return i != std::string_view::npos && std::string_view("=+-@\t\r").find(text[i]) != std::string_view::npos;
  }

  // Colunas da linha: nomes nao vazios, sem repeticao e sem formula.
  DbStatus check_row(const Row& row)
  {
    for (size_t i = 0; i < row.size(); ++i)
    {
      if (row[i].first.empty()) return DbStatus::InvalidColumns;
      for (size_t j = i + 1; j < row.size(); ++j)
        if (row[i].first == row[j].first) return DbStatus::InvalidColumns;
      if (is_formula(row[i].first) || is_formula(row[i].second)) return DbStatus::Formula;
    }
    return DbStatus::Ok;
  }

  // Poe os valores da linha nas colunas do cabecalho, a partir da segunda (a
  // primeira e o ID). Coluna que faltar fica vazia; a que nao existir, erro.
  DbStatus to_csv_row(const CsvRow& header, const Row& row, const std::string& id, CsvRow& out)
  {
    out.assign(header.size(), "");
    for (const Field& f : row)
    {
      const auto it = std::find(header.begin() + 1, header.end(), f.first);
      if (it == header.end()) return DbStatus::UnknownColumn;
      out[it - header.begin()] = f.second;
    }
    out[0] = id;
    return DbStatus::Ok;
  }

  // Abre a tabela travada e le o conteudo.
  DbStatus open_table(const fs::path& path, OpenMode mode, CsvFile& file, CsvTable& table)
  {
    if (!is_inside_data_dir(path)) return DbStatus::InvalidName;

    DbStatus st = from_csv(file.open(path, mode, LOCK_TIMEOUT_MS));
    if (st != DbStatus::Ok) return st;

    return from_csv(file.read(table));
  }

  bool has_id(const CsvRow& row, long long id)
  {
    long long row_id = 0;
    return DB::row_id(row, row_id) && row_id == id;
  }

  // Registra no log a operacao que deu certo.
  DbStatus logged(DbStatus st, const std::string& operation, const fs::path& path)
  {
    if (st == DbStatus::Ok) log_info(operation + ": " + quoted(path));
    return st;
  }
}  // namespace


const char* db_status_message(DbStatus st)
{
  switch (st)
  {
    case DbStatus::Ok:             return "Operacao concluida.";
    case DbStatus::InvalidName:    return "Nome de tabela invalido.";
    case DbStatus::InvalidColumns: return "Colunas invalidas: vazias ou repetidas.";
    case DbStatus::UnknownColumn:  return "A tabela nao possui uma das colunas informadas.";
    case DbStatus::NotFound:       return "Tabela nao encontrada.";
    case DbStatus::RowNotFound:    return "Nenhuma linha com esse ID.";
    case DbStatus::Formula:        return "Valores e colunas nao podem comecar com =, +, - ou @ (seriam formulas no Excel).";
    case DbStatus::Locked:         return "Arquivo em uso por outro programa (ex.: Excel) ou sem permissao.";
    case DbStatus::IoError:        return "Falha ao acessar o disco.";
    case DbStatus::BadFormat:      return "O arquivo .csv esta corrompido ou em formato invalido.";
  }
  return "Erro desconhecido.";
}

bool DB::row_id(const CsvRow& row, long long& id)
{
  if (row.empty() || row[0].empty()) return false;
  const char* begin = row[0].c_str();
  char* end = nullptr;
  errno = 0;
  id = std::strtoll(begin, &end, 10);
  return errno == 0 && end != begin && *end == '\0';
}

DbStatus DB::read(const fs::path& path, CsvTable& out)
{
  CsvFile file;
  return open_table(path, OpenMode::Existing, file, out);
}

DbStatus DB::remove(const fs::path& path)
{
  if (!is_inside_data_dir(path)) return DbStatus::InvalidName;

  CsvFile file;
  const DbStatus st = from_csv(file.open(path, OpenMode::Existing, LOCK_TIMEOUT_MS));
  if (st != DbStatus::Ok) return st;

  return logged(from_csv(file.remove()), "Tabela apagada", path);
}

DbStatus DB::insert_val(const fs::path& path, const Row& row, long long& id)
{
  // Conferido antes de abrir: tabela nova nunca fica criada por coluna invalida.
  DbStatus st = check_row(row);
  if (st != DbStatus::Ok) return st;

  CsvFile file;
  CsvTable table;
  st = open_table(path, OpenMode::CreateIfMissing, file, table);
  if (st != DbStatus::Ok) return st;

  if (table.header.empty())   // tabela nova: ID e as colunas da linha
  {
    table.header.push_back(ID_COLUMN);
    for (const Field& f : row)
      if (f.first != ID_COLUMN) table.header.push_back(f.first);
  }

  id = 0;
  for (const CsvRow& r : table.rows)
  {
    long long n = 0;
    if (row_id(r, n)) id = std::max(id, n);
  }
  ++id;

  CsvRow csv_row;
  st = to_csv_row(table.header, row, std::to_string(id), csv_row);
  if (st != DbStatus::Ok)
  {
    if (file.created()) file.remove();   // nao deixa arquivo vazio
    return st;
  }

  table.rows.push_back(std::move(csv_row));
  st = from_csv(file.write(table));
  if (st != DbStatus::Ok && file.created()) file.remove();
  return logged(st, "Linha " + std::to_string(id) + " inserida", path);
}

DbStatus DB::update_val(const fs::path& path, long long id, const Row& row)
{
  DbStatus st = check_row(row);
  if (st != DbStatus::Ok) return st;

  CsvFile file;
  CsvTable table;
  st = open_table(path, OpenMode::Existing, file, table);
  if (st != DbStatus::Ok) return st;

  CsvRow csv_row;
  st = to_csv_row(table.header, row, std::to_string(id), csv_row);
  if (st != DbStatus::Ok) return st;

  bool found = false;
  for (CsvRow& r : table.rows)
    if (has_id(r, id))
    {
      csv_row[0] = r[0];   // mantem o ID como estava escrito
      r = csv_row;
      found = true;
    }
  if (!found) return DbStatus::RowNotFound;

  return logged(from_csv(file.write(table)), "Linha " + std::to_string(id) + " alterada", path);
}

DbStatus DB::delete_val(const fs::path& path, long long id)
{
  CsvFile file;
  CsvTable table;
  DbStatus st = open_table(path, OpenMode::Existing, file, table);
  if (st != DbStatus::Ok) return st;

  const auto end = std::remove_if(table.rows.begin(), table.rows.end(),
                                  [&](const CsvRow& r) { return has_id(r, id); });
  if (end == table.rows.end()) return DbStatus::RowNotFound;
  table.rows.erase(end, table.rows.end());

  return logged(from_csv(file.write(table)), "Linha " + std::to_string(id) + " apagada", path);
}
