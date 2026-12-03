# Secretaria Virtual

A [Secretaria Virtual](https://github.com/codexx-dev/secretaria-virtual/releases) 
foi desenvolida com o principal intuito de facilitar o trabalho do secretário
escolar da prefeitura de Santos.

O site roda no navegador, e os dados ficam no seu computador, em planilhas
`.csv` que abrem no Excel. Quem grava esses arquivos é o componente nativo
(nat_comp), um pequeno programa que fica na bandeja do Windows.

## Features

- [x] Crachás (ônibus escolar).
- [ ] Requerimento Transporte Escolar.
- [ ] Requerimento de Matrícula
- [ ] Rematrícula
- [ ] Recadastramento Anual
- [ ] Lista de Contatos
- [ ] Lista de Autorizados
- [ ] Histórico Escolar
- [ ] Livro Ponto
- [ ] Planilha de Frequência
- [ ] Planilha Exedentes
- [ ] Modelos de Documentos

## Segurança

- **Os dados não saem do computador.** O site é estático: ele só conversa
  com o nat_comp, que atende apenas em `127.0.0.1` e não aceita conexões
  de outras máquinas.
- **Só sites autorizados chamam o nat_comp.** O navegador só deixa usar a
  API os endereços da lista de origens (CORS), além de `localhost`.
- **Proteção contra outros sites.** O nat_comp recusa requisições com outro
  `Host` (DNS rebinding) e alterações que não sejam JSON (formulários
  enviados por outros sites).
- **Arquivos só dentro da pasta de dados.** Nenhum caminho pode sair dela.
- **Planilhas seguras no Excel.** Valores que o Excel executaria como
  fórmula (começando com `=`, `+`, `-` ou `@`) são recusados.
- **Sem conflito com o Excel.** Enquanto grava, o nat_comp trava o arquivo;
  se a planilha estiver aberta no Excel, a gravação espera ou é recusada,
  e nada é corrompido.

## Instalação

1. Baixe o nat_comp na página de
   [Releases](https://github.com/codexx-dev/secretaria-virtual/releases) (win 8, 10 e 11).
2. Execute o arquivo baixado. Ele se instala em
   `%APPDATA%\SecretariaVirtual`, passa a iniciar junto com o Windows e
   aparece como um ícone na bandeja. Como o executável não é assinado, o
   Windows pode mostrar um aviso na primeira vez.
3. Abra o site: https://codexx-dev.github.io/secretaria-virtual/

Os dados ficam em `Documentos\SecretariaVirtual`. Para usar outra pasta,
clique no ícone da bandeja e escolha **Mudar Pasta de Dados...**. Pelo
mesmo menu dá para reiniciar ou encerrar o nat_comp.

## Compilando a partir das fontes

### Requisitos

- [Node.js](https://nodejs.org) 24 ou mais novo
- [MSYS2](https://www.msys2.org), no ambiente CLANG64, com:
  `pacman -S mingw-w64-clang-x86_64-clang mingw-w64-clang-x86_64-cmake mingw-w64-clang-x86_64-ninja`

### Site

    npm ci
    npm run dev      # servidor de desenvolvimento
    npm run build    # site estático em .output/public

Para publicar o site numa subpasta (como no GitHub Pages), defina
`BASE_PATH` no build, por exemplo `BASE_PATH=/secretaria-virtual`.

### nat_comp

1. Copie `native/origins.example.txt` para `native/origins.txt` e ajuste a
   lista de sites que podem chamar o nat_comp.
2. Compile:

       cmake -S native -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
       cmake --build build

   Os executáveis ficam em `build/` (`nat_comp_win10.exe` e
   `nat_comp_win8.exe`).

### Testes

    npm test

Roda os testes do site e do nat_comp. Os do nat_comp usam o executável em
`build/`, então compile antes.

## Licença

Distribuído sob a [GNU GPL v3.0](LICENSE).
