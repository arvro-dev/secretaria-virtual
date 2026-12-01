// Testes do cliente da API (src/lib/api.ts) e da lista de pendentes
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
    const rows = server.tables.get(searchParams.get("src"));
    return rows ? reply(200, rows) : reply(404, { err: "Tabela nao encontrada." });
  }

  const body = JSON.parse(init.body);
  const rows = server.tables.get(body.src) ?? [];
  const hasId = (r) => Number(r.id) === body.id;

  switch (init.method) {
    case "POST": {
      assert.equal("id" in body.row, false, "o ID vai fora da linha");
      const status = server.refuse.get(body.row.nome);
      if (status) return reply(status, { err: `Recusado (${status}).` });
      const id = Math.max(0, ...rows.map((r) => Number(r.id) || 0)) + 1;
      server.tables.set(body.src, [...rows, { id: String(id), ...body.row }]);
      return reply(201, { id });
    }
    case "PUT": {
      if (!rows.some(hasId)) return reply(404, { err: "Nenhuma linha com esse ID." });
      server.tables.set(body.src, rows.map((r) => (hasId(r) ? { id: r.id, ...body.row } : r)));
      return reply(204);
    }
    case "DELETE": {
      if (body["delete-all"]) {
        server.tables.delete(body.src);
        return reply(204);
      }
      if (!rows.some(hasId)) return reply(404, { err: "Nenhuma linha com esse ID." });
      server.tables.set(body.src, rows.filter((r) => !hasId(r)));
      return reply(204);
    }
  }
};

const { ApiError, dados, imagem, OfflineError, sendPending } = await import("../../src/lib/api.ts");
const { pending } = await import("../../src/lib/pending.ts");

const SRC = "TRANSPORTE/CRACHA/LISTA DE ALUNOS";
const ana = { id: "1", nome: "Ana", sala: "1A" };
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

describe("servidor no ar", () => {
  test("list devolve as linhas com ID; create devolve o ID do servidor", async () => {
    assert.deepEqual(await dados.list(SRC), [ana]);
    assert.deepEqual(await dados.create(SRC, bia), { id: 2, where: "server" });
    assert.deepEqual(server.tables.get(SRC), [ana, { id: "2", ...bia }]);
  });

  test("update e remove agem pelo ID; ID na linha e ignorado", async () => {
    await dados.update(SRC, 1, { id: "99", ...caio });
    assert.deepEqual(server.tables.get(SRC), [{ id: "1", ...caio }]);
    await dados.remove(SRC, 1);
    assert.deepEqual(server.tables.get(SRC), []);
    await assert.rejects(dados.remove(SRC, 1), (e) => e instanceof ApiError && e.status === 404);
  });
});

describe("servidor fora do ar", () => {
  test("create guarda no localStorage, no formato src -> linhas, com ID provisorio", async () => {
    server.up = false;
    assert.deepEqual(await dados.create(SRC, bia), { id: 1, where: "pending" });
    assert.deepEqual(await dados.create(SRC, bia), { id: 2, where: "pending" }); // linhas iguais: ok
    assert.deepEqual(JSON.parse(storage.get("secretaria-virtual.pendentes")), {
      [SRC]: [{ id: "1", ...bia }, { id: "2", ...bia }],
    });
  });

  test("ID provisorio e um contador: nao se repete depois de apagar", async () => {
    assert.equal(pending.add(SRC, bia), 1);
    assert.equal(pending.add(SRC, caio), 2);
    assert.equal(pending.remove(SRC, 2), true);
    assert.equal(pending.add(SRC, caio), 3);
  });

  test("pendentes sao editados e apagados a parte, pelo ID provisorio", async () => {
    const id = pending.add(SRC, bia);
    assert.equal(pending.update(SRC, id, caio), true);
    assert.deepEqual(pending.list(SRC), [{ id: String(id), ...caio }]);
    assert.equal(pending.update(SRC, 99, caio), false);
    assert.equal(pending.remove(SRC, id), true);
    assert.equal(storage.has("secretaria-virtual.pendentes"), false);
  });

  test("list devolve null; update, remove e removeAll falham", async () => {
    server.up = false;
    assert.equal(await dados.list(SRC), null);
    await assert.rejects(dados.update(SRC, 1, caio), OfflineError);
    await assert.rejects(dados.remove(SRC, 1), OfflineError);
    await assert.rejects(dados.removeAll(SRC), OfflineError);
  });
});

describe("envio dos pendentes", () => {
  test("uma resposta do servidor envia os pendentes, sem o ID provisorio", async () => {
    server.up = false;
    await dados.create(SRC, bia);
    await dados.create("OUTRA/TABELA", caio);

    server.up = true;
    await dados.list(SRC); // resposta -> status "online" -> envio
    await sendPending();
    assert.ok(pending.isEmpty());
    assert.deepEqual(server.tables.get(SRC), [ana, { id: "2", ...bia }]);
    assert.deepEqual(server.tables.get("OUTRA/TABELA"), [{ id: "1", ...caio }]);
  });

  test("linha recusada (400) continua pendente, com o erro, e nao e reenviada", async () => {
    server.refuse.set("Bia", 400);
    const id = pending.add(SRC, bia);
    pending.add(SRC, caio);
    await sendPending();
    assert.deepEqual(pending.list(SRC), [{ id: String(id), ...bia }]);
    assert.deepEqual(pending.errors(), [{ src: SRC, id, message: "Recusado (400)." }]);

    server.refuse.delete("Bia");
    await sendPending();
    assert.equal(pending.list(SRC).length, 1, "so volta a ser enviada depois de editada");
  });

  test("servidor fora ou arquivo em uso (423) para o envio e mantem tudo", async () => {
    pending.add(SRC, bia);
    server.up = false;
    await sendPending();
    assert.equal(pending.list(SRC).length, 1);

    server.up = true;
    server.refuse.set("Bia", 423);
    await sendPending();
    assert.equal(pending.list(SRC).length, 1);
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
