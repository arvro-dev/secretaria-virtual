// Testes do cliente da API (src/lib/api.ts) e da fila de alteracoes
// (src/lib/pending.ts). O Node roda os .ts apagando os tipos; fetch e
// localStorage sao simulados.

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

// localStorage do navegador, em memoria.
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};

// nat_comp simulado: tabelas em memoria, com ID na primeira coluna e as
// mesmas respostas do real.
const server = {
  up: true,
  tables: new Map(),
  // status a responder no POST de uma linha com este nome
  refuse: new Map(),
};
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
    const rows = server.tables.get(searchParams.get("table"));
    return rows ? reply(200, rows) : reply(404, { err: "Tabela nao encontrada." });
  }

  const body = JSON.parse(init.body);
  const rows = server.tables.get(body.table) ?? [];
  const hasId = (r) => Number(r.id) === body.id;

  switch (init.method) {
    case "POST": {
      assert.equal("id" in body.row, false, "o ID vai fora da linha");
      const status = server.refuse.get(body.row.nome);
      if (status) return reply(status, { err: `Recusado (${status}).` });
      const id = Math.max(0, ...rows.map((r) => Number(r.id) || 0)) + 1;
      server.tables.set(body.table, [...rows, { id: String(id), ...body.row }]);
      return reply(201, { id });
    }
    case "PUT": {
      if (!rows.some(hasId)) return reply(404, { err: "Nenhuma linha com esse ID." });
      server.tables.set(body.table, rows.map((r) => (hasId(r) ? { id: r.id, ...body.row } : r)));
      return reply(204);
    }
    case "DELETE": {
      if (body["delete-all"]) {
        server.tables.delete(body.table);
        return reply(204);
      }
      if (!rows.some(hasId)) return reply(404, { err: "Nenhuma linha com esse ID." });
      server.tables.set(body.table, rows.filter((r) => !hasId(r)));
      return reply(204);
    }
  }
};

const { ApiError, dados, imagem, OfflineError, sendPending } = await import("../../src/lib/api.ts");
const { applyQueue, queue } = await import("../../src/lib/pending.ts");

const SRC = "TRANSPORTE/CRACHA/LISTA DE ALUNOS";
const ana = { id: "1", nome: "Ana", sala: "1A" };
const bia = { nome: "Bia", sala: "2B" };
const caio = { nome: "Caio", sala: "3C" };
const fila = () => JSON.parse(storage.get("secretaria-virtual.fila") ?? "[]");

beforeEach(async () => {
  await sendPending(); // termina envio de um teste anterior
  storage.clear();
  server.up = true;
  server.tables = new Map([[SRC, [ana]]]);
  server.refuse.clear();
});

describe("servidor no ar", () => {
  test("vai direto: create devolve o ID do servidor; update e remove agem pelo ID", async () => {
    assert.deepEqual(await dados.list(SRC), [ana]);
    assert.equal(await dados.create(SRC, bia), 2);
    assert.equal(await dados.update(SRC, 1, { id: "99", ...caio }), true); // id na linha e ignorado
    assert.equal(await dados.remove(SRC, 2), true);
    assert.deepEqual(server.tables.get(SRC), [{ id: "1", ...caio }]);
    assert.ok(queue.isEmpty());
  });

  test("recusa do servidor (404) continua sendo erro", async () => {
    await assert.rejects(dados.remove(SRC, 99), (e) => e instanceof ApiError && e.status === 404);
  });
});

describe("servidor fora do ar", () => {
  test("nada falha: tudo vai para a fila, com ID provisorio negativo", async () => {
    server.up = false;
    assert.equal(await dados.create(SRC, bia), -1);
    assert.equal(await dados.update(SRC, 1, caio), false);
    assert.equal(await dados.remove(SRC, 1), false);
    assert.equal(await dados.create(SRC, bia), -2); // linhas iguais: ok
    assert.deepEqual(fila(), [
      { op: "insert", table: SRC, id: -1, row: bia },
      { op: "update", table: SRC, id: 1, row: caio },
      { op: "remove", table: SRC, id: 1 },
      { op: "insert", table: SRC, id: -2, row: bia },
    ]);
  });

  test("editar ou apagar linha provisoria muda a propria insercao", async () => {
    server.up = false;
    const id = await dados.create(SRC, bia);
    await dados.update(SRC, id, caio);
    assert.deepEqual(fila(), [{ op: "insert", table: SRC, id, row: caio }]);
    await dados.remove(SRC, id);
    assert.ok(queue.isEmpty());
    assert.equal(await dados.create(SRC, bia), -2, "o contador nao se repete");
  });

  test("applyQueue mostra as linhas do servidor com a fila aplicada", () => {
    const ops = [
      { op: "insert", table: SRC, id: -1, row: bia },
      { op: "update", table: SRC, id: 1, row: caio },
      { op: "insert", table: "OUTRA", id: -2, row: caio },
    ];
    assert.deepEqual(applyQueue(ops, SRC, [ana]), [{ id: "1", ...caio }, { id: "-1", ...bia }]);
    assert.deepEqual(applyQueue([...ops, { op: "remove", table: SRC, id: 1 }], SRC, [ana]), [{ id: "-1", ...bia }]);
  });
});

describe("envio da fila", () => {
  test("uma resposta do servidor envia a fila, em ordem", async () => {
    server.up = false;
    await dados.create(SRC, bia);
    await dados.update(SRC, 1, caio);
    await dados.create("OUTRA/TABELA", caio);

    server.up = true;
    await dados.list(SRC); // resposta -> status "online" -> envio
    await sendPending();
    assert.ok(queue.isEmpty());
    assert.deepEqual(server.tables.get(SRC), [{ id: "1", ...caio }, { id: "2", ...bia }]);
    assert.deepEqual(server.tables.get("OUTRA/TABELA"), [{ id: "1", ...caio }]);
  });

  test("com a fila por enviar, novas alteracoes tambem entram nela (para manter a ordem)", async () => {
    server.refuse.set("Bia", 423); // arquivo em uso: a fila nao anda
    server.up = false;
    await dados.create(SRC, bia);
    server.up = true;
    assert.equal(await dados.update(SRC, 1, caio), false);
    assert.equal(fila().length, 2);
  });

  test("400/404 saem da fila; servidor fora ou 423 param o envio", async () => {
    server.up = false;
    await dados.remove(SRC, 99); // nao existe no servidor: 404
    await dados.create(SRC, bia);
    server.refuse.set("Bia", 423);

    server.up = true;
    await sendPending();
    assert.deepEqual(fila(), [{ op: "insert", table: SRC, id: -1, row: bia }]);

    server.refuse.delete("Bia");
    await sendPending();
    assert.ok(queue.isEmpty());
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
