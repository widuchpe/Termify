import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildWeb } from './build-web.mjs';

const { output } = await buildWeb();
const port = Number(process.env.TERMIFY_PREVIEW_PORT || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
const server = createServer(async (request, response) => {
    try {
        if (!['GET', 'HEAD'].includes(request.method)) {
            response.writeHead(405, { Allow: 'GET, HEAD' }); response.end(); return;
        }
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const name = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
        const manifest = JSON.parse(await readFile(path.join(output, 'termify-release.json'), 'utf8'));
        const allowed = new Set([...Object.keys(manifest.files), 'termify-release.json']);
        if (!allowed.has(name)) { response.writeHead(404); response.end('Not part of the static preview. PHP runs on the hosting server.'); return; }
        const data = await readFile(path.join(output, name));
        response.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        response.end(request.method === 'HEAD' ? undefined : data);
    } catch { response.writeHead(400); response.end('Bad request'); }
});
server.listen(port, '127.0.0.1', () => {
    console.log(`Preview: http://127.0.0.1:${port}/app.html`);
    console.log('Public Supabase configuration matches production. This is not an isolated test database. PHP endpoints are not proxied.');
});
server.on('error', error => { console.error(error.message); process.exitCode = 1; });
