// Cliente da API do componente nativo (nat_comp), que roda no PC do usuario.
// O site e estatico: a porta do componente fica no localStorage do navegador.
//
// Com o componente fora do ar, as tabelas usam a lista de pendentes
// (pending.ts):
//   - inserir: a linha fica pendente;
//   - editar ou apagar uma linha pendente: muda so a lista de pendentes;
//   - editar ou apagar outra linha, ou apagar a tabela: falha (OfflineError).
// Toda resposta do servidor atualiza o status para "online", e isso dispara
// o envio dos pendentes (setStatus).
import { type Row, pending } from "./pending.ts";

export type { Row };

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

// Avisos de mudanca de status (para o store atualizar a tela). Toda chamada
// informa o status; o App tambem faz um ping ao abrir e a cada 30 s.
const statusListeners = new Set<(status: Status) => void>();
let lastStatus: Status | undefined;

/**
 * Avisa fn a cada resposta. Se ja houve alguma, fn recebe o ultimo status na
 * hora: quem se inscreve depois (ex.: um store carregado junto com a pagina)
 * nao perde a resposta do primeiro ping.
 */
export function onStatus(fn: (status: Status) => void): () => void {
  statusListeners.add(fn);
  if (lastStatus) fn(lastStatus);
  return () => statusListeners.delete(fn);
}
function setStatus(status: Status) {
  lastStatus = status;
  for (const fn of statusListeners) fn(status);

  // Respondeu: envia os pendentes, sem esperar (quem chamou nao depende
  // disso). Durante o envio, as respostas dele caem aqui de novo, mas
  // sendPending devolve o envio em andamento.
  if (status === "online" && !pending.isEmpty()) void sendPending();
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

/** Linha igual a uma ja pendente (o servidor responderia 409). */
export class DuplicateError extends Error {
  constructor() {
    super("Já existe uma linha igual.");
  }
}

/** Onde a operacao ficou: no servidor ou na lista de pendentes. */
export type Where = "server" | "pending";

// POST direto, sem fallback: usado tambem pelo envio dos pendentes.
async function insertRow(src: string, row: Row) {
  await request("POST", "/api/dados", { src, new: row });
}

/**
 * Tabelas: `src` e "PASTA/NOME" (o componente grava <dados>/PASTA/NOME.csv).
 * Erros: OfflineError, ApiError (recusa do servidor) e DuplicateError.
 */
export const dados = {
  /** Tabela do servidor, ou null se ele estiver fora. */
  async list(src: string): Promise<Row[] | null> {
    let res: Response;
    try {
      res = await request("GET", `/api/dados?src=${encodeURIComponent(src)}`);
    } catch (e) {
      if (e instanceof OfflineError) return null;
      throw e;
    }
    return res.json();
  },

  async create(src: string, row: Row): Promise<Where> {
    try {
      await insertRow(src, row);
    } catch (e) {
      if (!(e instanceof OfflineError)) throw e;
      if (!pending.add(src, row)) throw new DuplicateError();
      return "pending";
    }
    return "server";
  },

  async update(src: string, old: Row, row: Row): Promise<Where> {
    if (pending.has(src, old)) {
      if (!pending.update(src, old, row)) throw new DuplicateError();
      return "pending";
    }
    await request("PUT", "/api/dados", { src, old, new: row });
    return "server";
  },

  async remove(src: string, old: Row): Promise<Where> {
    if (pending.remove(src, old)) return "pending";
    await request("DELETE", "/api/dados", { src, old });
    return "server";
  },

  /** Apaga a tabela no servidor e as linhas pendentes dela. */
  async removeAll(src: string): Promise<void> {
    await request("DELETE", "/api/dados", { src, "delete-all": true });
    pending.clear(src);
  },
};

let sending: Promise<void> | null = null;

/**
 * Envia as linhas pendentes ao servidor, uma por vez (a ordem nao importa).
 *   - 201, ou 409 (ja esta no servidor): sai da lista, sem aviso;
 *   - 400: continua na lista, com o erro em pending.errors(); nao e reenviada
 *     ate ser editada ou a pagina ser recarregada;
 *   - servidor fora, 423, 500...: para e tenta na proxima chance.
 * Se ja houver um envio em andamento, devolve o mesmo.
 */
export function sendPending(): Promise<void> {
  // Limpa so depois de atribuir: com a lista vazia o envio termina na hora,
  // e um finally dentro dele rodaria antes da atribuicao, deixando "sending"
  // preso numa promessa ja resolvida.
  sending ??= send().finally(() => {
    sending = null;
  });
  return sending;
}

async function send() {
  for (const [src, rows] of Object.entries(pending.all())) {
    for (const row of rows) {
      if (pending.hasError(src, row)) continue;
      try {
        await insertRow(src, row);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          // ja estava no servidor
        } else if (e instanceof ApiError && e.status === 400) {
          pending.setError(src, row, e.message);
          continue;
        } else {
          return;
        }
      }
      // Remove pelo conteudo: a lista pode ter mudado durante o envio.
      pending.remove(src, row);
    }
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
