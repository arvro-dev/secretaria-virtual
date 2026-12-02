// Cliente da API do componente nativo (nat_comp), que roda no PC do usuario.
// O site e estatico: a porta do componente fica no localStorage do navegador.
//
// Com o componente fora do ar, as alteracoes nas tabelas vao para uma fila
// (pending.ts). Toda resposta do servidor atualiza o status para "online", e
// isso dispara o envio da fila (setStatus).
import { createSignal } from "solid-js";

import { ID_KEY, type Row, withoutId } from "./db.ts";
import { type Op, queue } from "./pending.ts";

export { ID_KEY as ID, type Row, withoutId };

// Rotas de configuracao desativadas no nat_comp: a pasta de dados muda pelo
// menu da bandeja ("Mudar Pasta de Dados...").
// export type Config = {
//   data: string;
//   port: number;
//   user: string;
// };

export const DEFAULT_PORT = 8080;
const PORT_KEY = "nat_comp.porta";

export function getPort(): number {
  if (typeof localStorage === "undefined") return DEFAULT_PORT;
  const port = Number(localStorage.getItem(PORT_KEY));
  return Number.isInteger(port) && port > 0 && port <= 65535
    ? port
    : DEFAULT_PORT;
}

export function setPort(port: number) {
  localStorage.setItem(PORT_KEY, String(port));
}

/** O servidor respondeu com erro; `status` e o codigo HTTP e `message` o texto de {"err"}. */
export class ApiError extends Error {
  // Campo declarado a parte (sem "readonly status" no construtor): o Node roda
  // este arquivo nos testes so apagando os tipos, e nao aceita essa sintaxe.
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Nao foi possivel falar com o componente nativo (desligado, porta errada, CORS). */
export class OfflineError extends Error {
  constructor() {
    super("Não foi possível conectar ao componente nativo.");
  }
}

/** Se o componente nativo respondeu a ultima chamada. */
export type Status = "online" | "offline";

// Status do componente nativo, pela ultima resposta (signal: a tela atualiza
// sozinha). "unknown" ate a primeira. Toda chamada informa o status; o App
// tambem faz um ping ao abrir e a cada 30 s.
const [status, setStatusSignal] = createSignal<Status | "unknown">("unknown");
export const nativeStatus = status;

function setStatus(status: Status) {
  setStatusSignal(status);

  // Respondeu: envia os pendentes, sem esperar (quem chamou nao depende
  // disso). Durante o envio, as respostas dele caem aqui de novo, mas
  // sendPending devolve o envio em andamento.
  if (status === "online" && !queue.isEmpty()) void sendPending();
}

async function request(
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${getPort()}${path}`, {
      method,
      headers:
        body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    setStatus("offline");
    throw new OfflineError();
  }
  setStatus("online"); // respondeu, mesmo que com erro

  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new ApiError(res.status, err?.err ?? `Erro ${res.status}.`);
  }
  return res;
}

/** true se o componente nativo responde. */
export async function ping(): Promise<boolean> {
  try {
    await request("GET", "/api/ping");
    return true;
  } catch {
    return false;
  }
}

// Chamadas diretas ao servidor, sem fila: usadas pelas funcoes abaixo e pelo
// envio da fila.
async function insertRow(table: string, row: Row): Promise<number> {
  const res = await request("POST", "/api/dados", {
    table,
    row: withoutId(row),
  });
  return (await res.json()).id;
}
function sendOp(o: Op): Promise<unknown> {
  if (o.op === "insert") return insertRow(o.table, o.row);
  if (o.op === "update")
    return request("PUT", "/api/dados", {
      table: o.table,
      id: o.id,
      row: withoutId(o.row),
    });
  return request("DELETE", "/api/dados", { table: o.table, id: o.id });
}

// Tenta no servidor; fora do ar (ou com a fila ainda por enviar, para manter
// a ordem), a operacao vai para a fila. Devolve true se foi direto.
async function direct(
  call: () => Promise<unknown>,
  enqueue: () => void,
): Promise<boolean> {
  if (queue.isEmpty()) {
    try {
      await call();
      return true;
    } catch (e) {
      if (!(e instanceof OfflineError)) throw e;
    }
  }
  enqueue();
  return false;
}

/**
 * Tabelas: `table` e o nome da tabela, "PASTA/NOME" (o componente grava
 * <dados>/PASTA/NOME.csv). A primeira coluna e o ID; as linhas chegam com ele
 * ("id": "7") e o servidor da o ID das novas. Editar e apagar agem em todas as
 * linhas com o ID.
 *
 * Com o servidor fora do ar, inserir, editar e apagar nao falham: vao para a
 * fila (pending.ts) e sao enviados quando ele voltar. Quem usa nao precisa
 * saber: o store mostra as linhas com a fila aplicada.
 */
export const dados = {
  /** Linhas do servidor, ou null se ele estiver fora. Nao inclui a fila. */
  async list(table: string): Promise<Row[] | null> {
    let res: Response;
    try {
      res = await request(
        "GET",
        `/api/dados?table=${encodeURIComponent(table)}`,
      );
    } catch (e) {
      if (e instanceof OfflineError) return null;
      throw e;
    }
    return res.json();
  },

  /** Nomes das tabelas da pasta ("PASTA" -> ["NOME", ...]), ou null se ele estiver fora. */
  async tables(folder: string): Promise<string[] | null> {
    try {
      const res = await request(
        "GET",
        `/api/dados/list?table=${encodeURIComponent(folder)}`,
      );
      return res.json();
    } catch (e) {
      if (e instanceof OfflineError) return null;
      throw e;
    }
  },

  /** Insere e devolve o ID (negativo e provisorio, se ficou na fila). */
  async create(table: string, row: Row): Promise<number> {
    let id = 0;
    await direct(
      async () => (id = await insertRow(table, row)),
      () => (id = queue.insert(table, row)),
    );
    return id;
  },

  /** Troca o conteudo de todas as linhas com o ID. true se foi direto. */
  update(table: string, id: number, row: Row): Promise<boolean> {
    return direct(
      () => sendOp({ op: "update", table, id, row }),
      () => queue.update(table, id, row),
    );
  },

  /** Apaga todas as linhas com o ID. true se foi direto. */
  remove(table: string, id: number): Promise<boolean> {
    return direct(
      () => sendOp({ op: "remove", table, id }),
      () => queue.remove(table, id),
    );
  },
};

let sending: Promise<void> | null = null;

/**
 * Envia a fila ao servidor, em ordem, uma operacao por vez.
 *   - deu certo, ou 400/404 (nunca vai dar certo): sai da fila;
 *   - servidor fora, 423, 500...: para e tenta na proxima chance.
 * Se ja houver um envio em andamento, devolve o mesmo.
 */
export function sendPending(): Promise<void> {
  // Limpa so depois de atribuir: com a fila vazia o envio termina na hora,
  // e um finally dentro dele rodaria antes da atribuicao, deixando "sending"
  // preso numa promessa ja resolvida.
  sending ??= send().finally(() => {
    sending = null;
  });
  return sending;
}

async function send() {
  for (let o = queue.all()[0]; o; o = queue.all()[0]) {
    try {
      await sendOp(o);
    } catch (e) {
      if (!(e instanceof ApiError && (e.status === 400 || e.status === 404)))
        return;
    }
    queue.shift();
  }
}

// Bytes -> base64, como o nat_comp espera em "bytes". Em partes: o
// String.fromCharCode de um arquivo inteiro estoura a pilha.
async function toBase64(image: Blob): Promise<string> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/**
 * Imagens: uma por `src` ("PASTA/NOME"). O nat_comp grava PASTA/NOME.png
 * (ou .jpg, .gif, .webp, pelo formato detectado) e aceita ate 5 MB.
 * Sem fallback: com o servidor fora, OfflineError. Recusas: ApiError (400
 * nao e imagem, 409 ja existe, 404 nao existe, 413 grande demais).
 */
export const imagem = {
  /** A imagem, ou null se nao existir. Para mostrar: URL.createObjectURL(blob). */
  async get(src: string): Promise<Blob | null> {
    try {
      const res = await request(
        "GET",
        `/api/imagem?src=${encodeURIComponent(src)}`,
      );
      return await res.blob();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },

  /** Grava uma imagem nova (ex.: o File de um <input type="file">). */
  async create(src: string, image: Blob): Promise<void> {
    await request("POST", "/api/imagem", { src, bytes: await toBase64(image) });
  },

  /** Troca a imagem que ja existe. */
  async update(src: string, image: Blob): Promise<void> {
    await request("PUT", "/api/imagem", { src, bytes: await toBase64(image) });
  },

  /** Grava a imagem, trocando a que existir. */
  async save(src: string, image: Blob): Promise<void> {
    try {
      await imagem.update(src, image);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      await imagem.create(src, image);
    }
  },

  /** Endereco da imagem, para usar direto num <img src>. */
  url(src: string): string {
    return `http://127.0.0.1:${getPort()}/api/imagem?src=${encodeURIComponent(src)}`;
  },
};

// Desativadas no nat_comp (ver Config, acima).
// export const configuracao = {
//   async get(): Promise<Config> {
//     return (await request("GET", "/api/configuracao")).json();
//   },
//   async set(config: Config): Promise<void> {
//     await request("POST", "/api/configuracao", config);
//   },
// };
