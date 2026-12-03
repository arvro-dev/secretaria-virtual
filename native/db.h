#pragma once

#include "csv_file.h"

#include <filesystem>
#include <string>
#include <utility>
#include <vector>

namespace fs = std::filesystem;

// Par coluna/valor.
using Field = std::pair<std::string, std::string>;
using Row   = std::vector<Field>;

enum class DbStatus
{
  Ok,
  InvalidName,      // caminho da tabela fora da pasta de dados
  InvalidColumns,   // coluna vazia ou repetida
  UnknownColumn,    // coluna que nao existe no cabecalho do .csv
  NotFound,         // tabela nao existe
  RowNotFound,      // nenhuma linha com o ID
  Formula,          // texto que o Excel executaria como formula (=, +, -, @)
  Locked,           // arquivo em uso (ex.: aberto no Excel) ou sem permissao
  IoError,          // outra falha de disco
  BadFormat,        // .csv corrompido ou editado de forma invalida
};

// Mensagem em portugues para mostrar ao usuario.
const char* db_status_message(DbStatus st);

// "Banco de dados" de arquivos .csv. Cada tabela e um arquivo dentro de
// ServerConfig::data_dir(); caminho fora dela -> InvalidName.
//
// A primeira coluna e sempre o ID (cabecalho "id"). O ID de uma linha nova e
// unico em toda a pasta de dados e nunca reaproveitado: vem do contador no
// arquivo oculto <pasta de dados>/.id (o ultimo ID dado), ou do maior ID
// numerico da tabela + 1, se for maior (IDs vazios ou nao numericos nao
// contam): sem o .id, nunca repete um ID da tabela.
// O arquivo pode ter sido editado no Excel e nada e conferido: pode haver
// IDs repetidos, e update_val/delete_val agem em todas as linhas com o ID.
// Linhas iguais sao permitidas.
//
// Nas linhas recebidas (Row) vao so as outras colunas; a que faltar fica vazia.
class DB
{
public:
  static constexpr const char* ID_COLUMN = "id";

  // Nomes das tabelas (.csv) direto na pasta, sem a extensao, em ordem.
  // Pasta que nao existe: lista vazia.
  static DbStatus list(const fs::path& dir, std::vector<std::string>& names);

  // Le a tabela inteira.
  static DbStatus read(const fs::path& path, CsvTable& out);

  // Apaga o arquivo da tabela.
  static DbStatus remove(const fs::path& path);

  // Acrescenta a linha e devolve o ID dela. Tabela inexistente e criada com
  // a coluna id e as colunas da linha.
  static DbStatus insert_val(const fs::path& path, const Row& row, long long& id);

  // Troca o conteudo de todas as linhas com o ID (o ID continua o mesmo).
  static DbStatus update_val(const fs::path& path, long long id, const Row& row);

  // Apaga todas as linhas com o ID.
  static DbStatus delete_val(const fs::path& path, long long id);

  // ID da linha (primeira coluna); false se vazio ou nao numerico.
  static bool row_id(const CsvRow& row, long long& id);
};
