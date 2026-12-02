// Linha de tabela (como o db.h do nat_comp), usada pelo api.ts e pelo pending.ts. Fica num arquivo
// proprio para os dois nao dependerem um do outro (o api.ts importa o
// pending.ts). Quem usa importa de "~/lib/api", que reexporta tudo daqui.

/** Linha de uma tabela: coluna -> valor (sempre texto, como no .csv). */
export type Row = Record<string, string>;

/** Nome da coluna do ID, sempre a primeira. */
export const ID_KEY = "id";

/** A linha sem a coluna ID (o servidor recebe o ID fora da linha). */
export function withoutId(row: Row): Row {
  const { [ID_KEY]: _, ...rest } = row;
  return rest;
}

//definição do banco de dados

export const ESCOLAS_TABLE_NAME = "ESCOLAS";

export type InfantilKey = "B1" | "B2" | "M1" | "M2" | "JD" | "PRÉ";
export type FundamentalKey1 = "1º" | "2º" | "3º" | "4º" | "5º";
export type FundamentalKey2 = "6º" | "7º" | "8º" | "9º";
export type SalaKey = InfantilKey | FundamentalKey1 | FundamentalKey2;
export type TipoCrachaKey = "regular" | "jornada ampliada";

export const SALAS: SalaKey[] = [
  "M2",
  "JD",
  "PRÉ",
  "1º",
  "2º",
  "3º",
  "4º",
  "5º",
  "6º",
  "7º",
  "8º",
  "9º",
];

/** Pasta das tabelas de crachas de uma escola, ano e tipo. */
export type CrachaPasta = {
  ume: string;
  ano: number;
  tipo: TipoCrachaKey;
};

/** Uma tabela por sala e turma: "1º-A". */
export type CrachaTable = CrachaPasta & {
  sala: SalaKey;
  turma: string;
};

export const CRACHA_PASTA = ({ ume, ano, tipo }: CrachaPasta) =>
  `${ume.toUpperCase()}/${ano}/TRANSPORTE ESCOLAR/${tipo.toUpperCase()}`;

export const CRACHA_TABLE_NAME = (t: CrachaTable) =>
  `${CRACHA_PASTA(t)}/${t.sala.toUpperCase()}-${t.turma.toUpperCase()}`;

/** "1º-A" (nome do arquivo) -> sala e turma; null se nao tiver o "-". */
export function parseSalaTurma(
  name: string,
): Pick<CrachaTable, "sala" | "turma"> | null {
  const i = name.indexOf("-");
  if (i < 0) return null;
  return { sala: name.slice(0, i) as SalaKey, turma: name.slice(i + 1) };
}

/** Foto de um cracha: a coluna "foto" da linha guarda imgName (o nat_comp poe a extensao). */
export const CRACHA_FOTO = (
  { ume, ano }: Pick<CrachaTable, "ume" | "ano">,
  imgName: string,
) => `${ume.toUpperCase()}/${ano}/TRANSPORTE ESCOLAR/FOTOS/${imgName}`;

/** "2026,MONTE CABRÃO,regular,1º,A" (como vem no link) */
export function parseCrachaTable(text: string): CrachaTable {
  const [ano, ume, tipo, sala, turma] = text.split(",");
  return {
    ume,
    ano: Number(ano),
    tipo: tipo as TipoCrachaKey,
    sala: sala as SalaKey,
    turma: turma ?? "",
  };
}
