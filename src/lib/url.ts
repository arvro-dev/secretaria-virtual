/** Endereco de uma pagina ou arquivo do site, com a pasta onde ele esta publicado (BASE_PATH). */
export const url = (path: string) =>
  import.meta.env.BASE_URL.replace(/\/$/, "") + path;
