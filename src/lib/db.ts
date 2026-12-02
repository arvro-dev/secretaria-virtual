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

export type InfantilKey = "B1" | "B2" | "M1" | "M2" | "JD" | "PRE";
export type FundamentalKey1 = "1º" | "2º" | "3º" | "4º" | "5º";
export type FundamentalKey2 = "6º" | "7º" | "8º" | "9º";
export type SalaKey = InfantilKey | FundamentalKey1 | FundamentalKey2;
export type TipoCrachaKey = 'regular' | 'jornada ampliada';

export type CrachaTable = {
  ume: string;
  ano: number;
  tipo: TipoCrachaKey;
  sala: SalaKey;
  turma: string;
};

export const CRACHA_TABLE_NAME = ({ume, ano, tipo, sala, turma} : CrachaTable) => (
  `${ume.toUpperCase()}/${ano}/TRANSPORTE ESCOLAR/` +
  `${tipo.toUpperCase()}/${sala.toUpperCase()}-${turma.toUpperCase()}`
);

/** "2026,MONTE CABRÃO,regular,1º" (como vem no link) */
export function parseCrachaTable(text: string): CrachaTable{
  const [ano, ume, tipo, serie, turma] = text.split(",");
  return {ume: ume,  ano: Number(ano), tipo: tipo as TipoCrachaKey, sala: serie as SalaKey, turma: turma };
}
