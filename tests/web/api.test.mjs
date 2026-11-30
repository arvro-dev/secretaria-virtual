// Testes da lista de pendentes (src/lib/pending.ts) e do fallback do cliente
// da API com o componente nativo fora do ar (src/lib/api.ts). O Node roda os .ts
// apagando os tipos; fetch e localStorage sao simulados.

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

// localStorage do navegador, em memoria.
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};

// nat_comp simulado: tabelas em memoria, com as mesmas respostas do real.
const server = {
  up: true,
  tables: new Map(),
  // status a responder no proximo POST de uma linha com este nome
  refuse: new Map(),
};
const same = (a, b) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k].trim() === b[k]?.trim());
const reply = (status, body) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// /api/imagem simulada: uma imagem por src, guardada em base64.
const images = new Map();
function image(init, params) {
  if ((init.method ?? "GET") === "GET") {
    const b64 = images.get(params.get("src"));
    return b64
      ? new Response(Buffer.from(b64, "base64"), { headers: { "Content-Type": "image/png" } })
      : reply(404, { err: "Imagem nao encontrada." });
  }
  const { src, bytes } = JSON.parse(init.body);
  if (init.method === "POST" && images.has(src)) return reply(409, { err: "A imagem ja existe." });
  if (init.method === "PUT" && !images.has(src)) return reply(404, { err: "Imagem nao encontrada." });
  images.set(src, bytes);
  return reply(init.method === "POST" ? 201 : 204);
}

globalThis.fetch = async (url, init = {}) => {
  if (!server.up) throw new TypeError("fetch failed");
  const { pathname, searchParams } = new URL(url);
  if (pathname === "/api/imagem") return image(init, searchParams);
  assert.equal(pathname, "/api/dados");

  if ((init.method ?? "GET") === "GET") {
    const rows = server.tables.get(searchParams.get("src"));
    return rows ? reply(200, rows) : reply(404, { err: "Tabela nao encontrada." });
  }

  const body = JSON.parse(init.body);
  const rows = server.tables.get(body.src) ?? [];

  switch (init.method) {
    case "POST": {
      const status = server.refuse.get(body.new.nome);
      if (status) return reply(status, { err: `Recusado (${status}).` });
      if (rows.some((r) => same(r, body.new))) return reply(409, { err: "Ja existe uma linha igual." });
      server.tables.set(body.src, [...rows, body.new]);
      return reply(201);
    }
    case "PUT": {
      const i = rows.findIndex((r) => same(r, body.old));
      if (i < 0) return reply(404, { err: "Linha nao encontrada." });
      rows[i] = body.new;
      return reply(204);
    }
    case "DELETE": {
      if (body["delete-all"]) {
        server.tables.delete(body.src);
        return reply(204);
      }
      const i = rows.findIndex((r) => same(r, body.old));
      if (i < 0) return reply(404, { err: "Linha nao encontrada." });
      rows.splice(i, 1);
      return reply(204);
    }
  }
};

const { ApiError, dados, DuplicateError, imagem, OfflineError, sendPending } = await import("../../src/lib/api.ts");
const { pending } = await import("../../src/lib/pending.ts");

const SRC = "TRANSPORTE/CRACHA/LISTA DE ALUNOS";
const ana = { nome: "Ana", sala: "1A" };
const bia = { nome: "Bia", sala: "2B" };
const caio = { nome: "Caio", sala: "3C" };

beforeEach(async () => {
  await sendPending(); // termina envio de um teste anterior
  storage.clear();
  pending.clear(SRC);
  server.up = true;
  server.tables = new Map([[SRC, [ana]]]);
  server.refuse.clear();
});

describe("servidor fora do ar", () => {
  test("inserir guarda no localStorage, no formato src -> linhas", async () => {
    server.up = false;
    assert.equal(await dados.create(SRC, bia), "pending");
    assert.deepEqual(JSON.parse(storage.get("secretaria-virtual.pendentes")), { [SRC]: [bia] });
    await assert.rejects(dados.create(SRC, { nome: " Bia ", sala: "2B" }), DuplicateError);
  });

  test("editar e apagar linha pendente muda so a lista de pendentes", async () => {
    server.up = false;
    await dados.create(SRC, bia);
    assert.equal(await dados.update(SRC, bia, caio), "pending");
    assert.deepEqual(pending.list(SRC), [caio]);
    assert.equal(await dados.remove(SRC, caio), "pending");
    assert.deepEqual(pending.list(SRC), []);
    assert.equal(storage.has("secretaria-virtual.pendentes"), false);
  });

  test("editar, apagar ou apagar a tabela fora dos pendentes falha", async () => {
    server.up = false;
    await assert.rejects(dados.update(SRC, ana, caio), OfflineError);
    await assert.rejects(dados.remove(SRC, ana), OfflineError);
    await assert.rejects(dados.removeAll(SRC), OfflineError);
    assert.equal(await dados.list(SRC), null);
  });
});

describe("envio dos pendentes", () => {
  test("uma chamada com sucesso envia os pendentes e esvazia a lista", async () => {
    server.up = false;
    await dados.create(SRC, bia);
    await dados.create("OUTRA/TABELA", caio);

    server.up = true;
    assert.deepEqual(await dados.list(SRC), [ana]);
    await sendPending();
    assert.ok(pending.isEmpty());
    assert.deepEqual(server.tables.get(SRC), [ana, bia]);
    assert.deepEqual(server.tables.get("OUTRA/TABELA"), [caio]);
  });

  test("linha que ja esta no servidor (409) sai da lista sem erro", async () => {
    pending.add(SRC, ana);
    await sendPending();
    assert.ok(pending.isEmpty());
    assert.deepEqual(pending.errors(), []);
  });

  test("linha recusada (400) continua pendente, com o erro, e nao e reenviada", async () => {
    server.refuse.set("Bia", 400);
    pending.add(SRC, bia);
    pending.add(SRC, caio);
    await sendPending();
    assert.deepEqual(pending.list(SRC), [bia]);
    assert.deepEqual(pending.errors(), [{ src: SRC, row: bia, message: "Recusado (400)." }]);

    server.refuse.delete("Bia");
    await sendPending();
    assert.deepEqual(pending.list(SRC), [bia], "so volta a ser enviada depois de editada");
  });

  test("servidor fora ou arquivo em uso (423) para o envio e mantem tudo", async () => {
    pending.add(SRC, bia);
    server.up = false;
    await sendPending();
    assert.deepEqual(pending.list(SRC), [bia]);

    server.up = true;
    server.refuse.set("Bia", 423);
    await sendPending();
    assert.deepEqual(pending.list(SRC), [bia]);
    assert.deepEqual(pending.errors(), []);
  });

  test("apagar a tabela no servidor apaga tambem os pendentes dela", async () => {
    server.refuse.set("Bia", 423);
    pending.add(SRC, bia);
    await dados.removeAll(SRC);
    assert.deepEqual(pending.list(SRC), []);
    assert.equal(server.tables.has(SRC), false);
  });
});

describe("imagem", () => {
  // Maior que um pedaco da conversao para base64 (32 KB), com todos os bytes.
  const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256);

  test("create envia em base64 e get devolve os mesmos bytes, ou null", async () => {
    server.up = true;
    await imagem.create("FOTOS/ANA", new Blob([bytes]));
    const blob = await imagem.get("FOTOS/ANA");
    assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes);
    assert.equal(await imagem.get("FOTOS/NINGUEM"), null);
  });

  test("create de imagem que existe e update de imagem que nao existe sao recusados", async () => {
    await assert.rejects(imagem.create("FOTOS/ANA", new Blob([bytes])), (e) => e instanceof ApiError && e.status === 409);
    await assert.rejects(imagem.update("FOTOS/NINGUEM", new Blob([bytes])), (e) => e instanceof ApiError && e.status === 404);
    await imagem.update("FOTOS/ANA", new Blob([bytes.slice(0, 10)]));
    assert.equal((await imagem.get("FOTOS/ANA")).size, 10);
  });

  test("com o servidor fora, falha (sem fallback)", async () => {
    server.up = false;
    await assert.rejects(imagem.get("FOTOS/ANA"), OfflineError);
    await assert.rejects(imagem.create("FOTOS/BIA", new Blob([bytes])), OfflineError);
  });
});
