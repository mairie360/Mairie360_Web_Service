// What the proxy, the guard and the WebSocket relay read from the contract: for each path, its methods and, when
// the operation has one, the media types of its request body. Generated next to contracts/openapi.json, so the
// running server never loads the schemas of the full document.

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

/** The reduction of an OpenAPI `paths` object: `{ [path]: { [method]: {} | { requestBody: { content } } } }`. */
export function contractPaths(paths) {
  return Object.fromEntries(Object.entries(paths).map(([template, item]) => [
    template,
    Object.fromEntries(METHODS.filter((method) => item?.[method]).map((method) => {
      const content = item[method].requestBody?.content;
      return [method, content ? { requestBody: { content: Object.fromEntries(Object.keys(content).map((type) => [type, {}])) } } : {}];
    })),
  ]));
}

/** The file contents of contracts/contract-paths.json for a contract document. */
export function contractPathsFile(document) {
  return `${JSON.stringify(contractPaths(document.paths), null, 2)}\n`;
}
