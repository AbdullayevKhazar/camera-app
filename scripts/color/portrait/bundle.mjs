import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import ts from 'typescript';

// file:// cannot import sibling modules reliably. Package just the worker's
// relative imports using the project's existing TypeScript compiler.
export function inlineEngine() {
  const modules = new Map();
  function visit(url) {
    if (modules.has(url.href)) return modules.get(url.href).id;
    const source = readFileSync(url, 'utf8');
    const item = { id: modules.size };
    modules.set(url.href, item);
    const imports = {};
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (!fileName.startsWith('.')) throw new Error('Unexpected browser dependency ' + fileName);
      imports[fileName] = visit(new URL(fileName, url));
    }
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    item.source =
      '(exports,load)=>{const require=path=>load(' +
      JSON.stringify(imports) +
      '[path]);\n' +
      outputText +
      '\n}';
    return item.id;
  }
  const entry = visit(new URL('./studio-engine.mjs', import.meta.url));
  const factories = Array.from(modules.values(), (m) => m.source);
  return `const factories=[${factories.join(',')}], loaded=[];
    function load(id){
      if(!loaded[id]) factories[id](loaded[id]={},load);
      return loaded[id];
    }
    const {previewCube,renderPixels}=load(${entry});`;
}
