// Builds everything into one page, ../battleframe.html, that opens with a double-click.
// Run: node build.ts, or node build.ts --serve to rebuild on every reload at http://localhost:8123
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const at = (p: string) => new URL(p, import.meta.url), file = (p: string) => readFileSync(at(p), 'utf8');
export async function bundle(): Promise<string> {
  const r = await build({ entryPoints: [at('src/main.ts').pathname.replace(/^\/(\w:)/, '$1')], bundle: true, write: false, format: 'esm', target: 'es2022', minify: true, legalComments: 'inline', charset: 'utf8', logLevel: 'warning' });
  // Function replacements, because the code may contain $ patterns.
  return file('src/index.html').replace('/*STYLE*/', () => file('src/ui/style.css')).replace('/*SCRIPT*/', () => r.outputFiles[0].text.replaceAll('</script', '<\\/script'));
}
if (import.meta.main) {
  if (process.argv.includes('--serve')) createServer(async (_q, s) => { try { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(await bundle()); } catch (e) { s.statusCode = 500; s.end(String(e)); } }).listen(8123, '127.0.0.1', () => console.log('http://localhost:8123'));
  else { const html = await bundle(); writeFileSync(at('../battleframe.html'), html); console.log(`battleframe.html: ${(html.length / 1024).toFixed(0)} KB`); }
}
