// Testes da API do nat_comp (componente nativo).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { BUILD_ORIGINS, startServer } from "./server.mjs";

const SRC = "TRANSPORTE ESCOLAR/ALUNOS";

let server;
before(async () => {
  server = await startServer();
});
after(() => server.stop());

function call(method, path, body) {
  return fetch(server.url + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
}

const getTable = () => call("GET", `/api/dados?table=${encodeURIComponent(SRC)}`);

describe("/api/dados", () => {
  const ana = { id: "1", nome: "Ana", mãe: "Maria" };
  const bia = { id: "7", nome: "Bia", mãe: "Joana" };
  const bia2 = { id: "7", nome: "Bia 2", mãe: "Joana" }; // ID repetido (editado no Excel)
  const semId = { id: "x", nome: "Sem", mãe: "Id" }; // ID nao numerico: nao conta

  before(async () => {
    await mkdir(join(server.dataDir, "TRANSPORTE ESCOLAR"));
    await writeFile(
      join(server.dataDir, `${SRC}.csv`),
      "\uFEFFid;nome;mãe\r\n1;Ana;Maria\r\n7;Bia;Joana\r\n7;Bia 2;Joana\r\nx;Sem;Id\r\n",
    );
  });

  const getRows = (id) =>
    call("GET", `/api/dados?table=${encodeURIComponent(SRC)}` + (id === undefined ? "" : `&id=${id}`));

  test("GET devolve a tabela, ou so as linhas de um ID", async () => {
    assert.deepEqual(await (await getTable()).json(), [ana, bia, bia2, semId]);
    assert.deepEqual(await (await getRows(7)).json(), [bia, bia2]);
    assert.equal((await getRows(99)).status, 404);
    assert.equal((await getRows("abc")).status, 400);
  });

  test("POST devolve o ID (maior + 1) e aceita linhas iguais", async () => {
    for (const expected of [8, 9]) {
      const res = await call("POST", "/api/dados", { table: SRC, row: { nome: "Caio", mãe: "Rosa" } });
      assert.equal(res.status, 201);
      assert.deepEqual(await res.json(), { id: expected });
    }
    assert.deepEqual(await (await getRows(9)).json(), [{ id: "9", nome: "Caio", mãe: "Rosa" }]);
  });

  test("PUT troca todas as linhas do ID; coluna que falta fica vazia", async () => {
    assert.equal((await call("PUT", "/api/dados", { table: SRC, id: 7, row: { nome: "Beatriz" } })).status, 204);
    const blank = { id: "7", nome: "Beatriz", mãe: "" };
    assert.deepEqual(await (await getRows(7)).json(), [blank, blank]);

    assert.equal((await call("PUT", "/api/dados", { table: SRC, id: 99, row: { nome: "X" } })).status, 404);
    assert.equal((await call("PUT", "/api/dados", { table: SRC, id: 1, row: { pai: "X" } })).status, 400);
    assert.equal((await call("PUT", "/api/dados", { table: SRC, id: "1", row: { nome: "X" } })).status, 400);
  });

  test("DELETE apaga todas as linhas do ID e, com delete-all, a tabela", async () => {
    assert.equal((await call("DELETE", "/api/dados", { table: SRC, id: 7 })).status, 204);
    assert.equal((await getRows(7)).status, 404);
    assert.equal((await call("DELETE", "/api/dados", { table: SRC, id: 7 })).status, 404);

    assert.equal((await call("DELETE", "/api/dados", { table: SRC, "delete-all": true })).status, 204);
    assert.equal((await getTable()).status, 404);
  });

  test("POST em tabela nova a cria com ID na primeira coluna", async () => {
    const res = await call("POST", "/api/dados", { table: "/" + SRC, row: { nome: "Davi", mãe: "Rosa" } }); // "/" no inicio
    assert.deepEqual(await res.json(), { id: 10 }); // 8 e 9 ja foram dados (e apagados): sem reaproveitar
    assert.equal(await readFile(join(server.dataDir, ".id"), "utf8"), "10");
    assert.match(execFileSync("attrib", [join(server.dataDir, ".id")], { encoding: "utf8" }), /^[ A-Z]*\bH\b/); // oculto
    assert.equal(await readFile(join(server.dataDir, `${SRC}.csv`), "utf8"), "\uFEFFid;nome;mãe\r\n10;Davi;Rosa\r\n");
  });

  test("sem o .id (apagado), o ID novo continua maior que os da tabela", async () => {
    await rm(join(server.dataDir, ".id"));
    const res = await call("POST", "/api/dados", { table: SRC, row: { nome: "Eva", mãe: "Rosa" } });
    assert.deepEqual(await res.json(), { id: 11 });
  });

  test("GET list devolve as tabelas da pasta, sem a extensao", async () => {
    await writeFile(join(server.dataDir, "TRANSPORTE ESCOLAR", "1º-A.csv"), "﻿id\r\n");
    const list = (dir) => call("GET", `/api/dados/list?table=${encodeURIComponent(dir)}`);
    assert.deepEqual(await (await list("TRANSPORTE ESCOLAR")).json(), ["1º-A", "ALUNOS"]);
    assert.deepEqual(await (await list("NAO EXISTE")).json(), []);
    assert.equal((await list("../x")).status, 400);
  });

  test("recusa tabela fora da pasta de dados", async () => {
    const res = await call("GET", "/api/dados?table=../../x");
    assert.equal(res.status, 400);
    assert.ok((await res.json()).err);
  });

  test("recusa formulas do Excel nos valores", async () => {
    const res = await call("POST", "/api/dados", { table: SRC, row: { nome: '=HYPERLINK("http://x")', mãe: "Joana" } });
    assert.equal(res.status, 400);
  });

  test("registra as respostas no log.txt, com a descricao do erro", async () => {
    const log = await readFile(server.logFile, "utf8");
    assert.match(log, /\[INFO\] POST \/api\/dados -> 201/);
    assert.match(log, /\[ERRO\] DELETE \/api\/dados -> 404 \{"err":"Nenhuma linha com esse ID\."\}/);
  });

  test("nao registra o ping no log.txt (o site chama a cada 30 s)", async () => {
    // startServer ja chamou /api/ping ate o servidor responder.
    assert.equal((await fetch(`${server.url}/api/ping`)).status, 200);
    assert.doesNotMatch(await readFile(server.logFile, "utf8"), /\/api\/ping/);
  });

  test("nome de tabela com quebra de linha nao cria linha falsa no log", async () => {
    await call("GET", `/api/dados?table=${encodeURIComponent("x\n2000-01-01 00:00:00 [INFO] falso")}`);
    assert.doesNotMatch(await readFile(server.logFile, "utf8"), /^2000-01-01/m);
  });
});

describe("/api/imagem", () => {
  const IMG = "TRANSPORTE ESCOLAR/FOTOS/ANA";
  // PNG 1x1 de verdade; o "JPEG" so precisa da assinatura (FF D8 FF).
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64",
  );
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const getImage = (src = IMG) => fetch(`${server.url}/api/imagem?src=${encodeURIComponent(src)}`);
  const folder = () => join(server.dataDir, "TRANSPORTE ESCOLAR", "FOTOS");

  test("POST grava com a extensao do formato e GET devolve os mesmos bytes", async () => {
    const dataUrl = "data:image/png;base64," + png.toString("base64"); // como o FileReader gera
    assert.equal((await call("POST", "/api/imagem", { src: IMG, bytes: dataUrl })).status, 201);
    assert.deepEqual(await readdir(folder()), ["ANA.png"]);

    const res = await getImage();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), png);
  });

  test("POST recusa imagem que ja existe; PUT troca, inclusive de formato", async () => {
    assert.equal((await call("POST", "/api/imagem", { src: IMG, bytes: png.toString("base64") })).status, 409);

    assert.equal((await call("PUT", "/api/imagem", { src: IMG, bytes: jpeg.toString("base64") })).status, 204);
    assert.deepEqual(await readdir(folder()), ["ANA.jpg"]); // uma imagem so por src
    const res = await getImage();
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), jpeg);
  });

  test("recusa o que nao e imagem, src fora da pasta e imagem inexistente", async () => {
    const text = Buffer.from("nao sou imagem").toString("base64");
    assert.equal((await call("POST", "/api/imagem", { src: "FOTOS/X", bytes: text })).status, 400);
    assert.equal((await call("POST", "/api/imagem", { src: "FOTOS/X", bytes: "@@@" })).status, 400);
    assert.equal((await call("POST", "/api/imagem", { src: "../../x", bytes: png.toString("base64") })).status, 400);
    assert.equal((await call("PUT", "/api/imagem", { src: "FOTOS/NAO-EXISTE", bytes: png.toString("base64") })).status, 404);
    assert.equal((await getImage("FOTOS/NAO-EXISTE")).status, 404);
  });
});

/*
Rotas de configuracao desativadas no nat_comp (server_routes.cpp): a pasta
de dados muda pelo menu da bandeja.

describe("/api/configuracao", () => {
  test("GET devolve a configuracao atual", async () => {
    const config = await (await call("GET", "/api/configuracao")).json();
    assert.deepEqual(Object.keys(config).sort(), ["data", "port", "user"]);
    assert.equal(config.user, "teste");
  });

  test("POST recusa valor invalido e grava o valido no config.json", async () => {
    assert.equal((await call("POST", "/api/configuracao", { port: 70000 })).status, 400);

    const res = await call("POST", "/api/configuracao", { user: "Secretária 1" });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).user, "Secretária 1");
    assert.equal(JSON.parse(await readFile(server.configFile, "utf8")).usuario, "Secretária 1");
  });

  test("POST so aceita pasta dentro da pasta do usuario e usa a pasta do app dentro dela", async () => {
    const outside = process.env.SystemRoot; // C:\Windows
    assert.equal((await call("POST", "/api/configuracao", { data: outside })).status, 400);

    const chosen = join(server.dataDir, "nova pasta");
    await mkdir(chosen);
    const res = await call("POST", "/api/configuracao", { data: chosen });
    assert.equal(res.status, 200);
    const { data } = await res.json();
    assert.equal(data, join(chosen, "SecretariaVirtual"));

    // Mandar de volta a pasta do app nao cria outra dentro dela.
    assert.equal((await (await call("POST", "/api/configuracao", { data })).json()).data, data);
  });
});
*/

describe("CORS", () => {
  const ping = (origin, method = "GET") =>
    fetch(`${server.url}/api/ping`, { method, headers: { Origin: origin, "Access-Control-Request-Method": "PUT" } });

  test("aceita as origens do origins.txt e localhost em qualquer porta, inclusive no preflight", async () => {
    for (const origin of [...BUILD_ORIGINS, "http://localhost:5173", "http://127.0.0.1"]) {
      const res = await ping(origin);
      assert.equal(res.status, 200, origin);
      assert.equal(res.headers.get("access-control-allow-origin"), origin);
    }

    const preflight = await ping("http://localhost:3000", "OPTIONS");
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get("access-control-allow-methods"), /PUT/);
  });

  test("recusa outras origens, inclusive as parecidas com localhost", async () => {
    for (const origin of ["https://outro-site.example", "http://localhost.outro-site.example"])
      assert.equal((await ping(origin)).status, 403, origin);
  });
});

describe("protecao contra outros sites", () => {
  test("recusa Host diferente do servidor (DNS rebinding)", async () => {
    const status = await new Promise((ok, fail) =>
      get(`${server.url}/api/ping`, { headers: { Host: "site-malicioso.example:8080" } }, (res) => {
        res.resume();
        ok(res.statusCode);
      }).on("error", fail),
    );
    assert.equal(status, 403);
  });

  test("recusa alteracao sem Content-Type JSON (formulario de outro site)", async () => {
    const res = await fetch(`${server.url}/api/dados`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ table: SRC, row: { nome: "Caio", mãe: "Rosa" } }),
    });
    assert.equal(res.status, 415);
  });
});

describe("config.json na inicializacao", () => {
  test("opcao ausente e completada com o padrao e opcao antiga e removida", async () => {
    const s = await startServer({
      editConfig: (c) => {
        delete c.usuario;
        c.origins = ["https://outro-site.example"]; // saiu do config.json
      },
    });
    try {
      const saved = JSON.parse(await readFile(s.configFile, "utf8"));
      assert.equal(saved.usuario, "default");
      assert.equal(saved.origins, undefined);
    } finally {
      await s.stop();
    }
  });
});
