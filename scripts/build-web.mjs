import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const projectRoot = fileURLToPath(new URL('../', import.meta.url));
export const sharedFiles = ['app.html', 'termify.css', 'termify-core.js', 'termify-app.js', 'termify-config.json'];
export const publicPages = ['index.html', 'blog.html', 'prywatnosc.html', 'regulamin.html'];
export const configMarker = '<!-- TERMIFY_PUBLIC_CONFIG -->';
export const digest = value => createHash('sha256').update(value).digest('hex');

export function validateConfig(config) {
    const keys = ['schemaVersion', 'siteOrigin', 'supabaseURL', 'supabaseAnonKey', 'requiredMigrations'];
    if (Object.keys(config).some(key => !keys.includes(key)) || keys.some(key => !(key in config))) {
        throw new Error('Public configuration must contain only the documented keys. Never add server secrets.');
    }
    if (config.schemaVersion !== 1) throw new Error('Unsupported configuration schema.');
    for (const key of ['siteOrigin', 'supabaseURL']) {
        const url = new URL(config[key]);
        if (url.protocol !== 'https:' || url.origin !== config[key] || url.username || url.password) {
            throw new Error(`${key} must be an HTTPS origin without a path, query or credentials.`);
        }
    }
    if (typeof config.supabaseAnonKey !== 'string') throw new Error('Missing public Supabase key.');
    if (!config.supabaseAnonKey.startsWith('sb_publishable_')) {
        let payload;
        try { payload = JSON.parse(Buffer.from(config.supabaseAnonKey.split('.')[1], 'base64url').toString()); }
        catch { throw new Error('Expected a public Supabase key.'); }
        if (payload.role !== 'anon' || new URL(config.supabaseURL).hostname !== `${payload.ref}.supabase.co`) {
            throw new Error('The key must have the anon role and match the configured Supabase project.');
        }
    }
    if (!Array.isArray(config.requiredMigrations) || config.requiredMigrations.some(name => !/^[0-9]{8}_[a-z0-9_]+$/.test(name))) {
        throw new Error('Invalid migration identifiers.');
    }
    return config;
}

export function configScript(config) {
    return '<script>window.TermifyConfig = Object.freeze(' + JSON.stringify(config).replaceAll('<', '\\u003c') + ');</script>';
}

function replaceOnce(source, marker, value) {
    if (source.split(marker).length !== 2) throw new Error(`Expected exactly one resource marker: ${marker}`);
    return source.replace(marker, () => value);
}

export async function buildWeb({ root = projectRoot, output = path.join(root, 'dist/web') } = {}) {
    const source = path.join(root, 'Termify');
    const buffers = Object.fromEntries(await Promise.all([...sharedFiles, ...publicPages].map(async name => [name, await readFile(path.join(source, name))])));
    const config = validateConfig(JSON.parse(buffers['termify-config.json'].toString()));
    const migrations = await Promise.all(config.requiredMigrations.map(async name => ({
        name, sha256: digest(await readFile(path.join(root, 'Backend', name + '.sql')))
    })));
    const sources = Object.fromEntries(Object.entries(buffers).map(([name, value]) => [name, digest(value)]));
    const revision = digest(JSON.stringify({ sources, migrations })).slice(0, 16);
    let html = replaceOnce(buffers['app.html'].toString(), configMarker, configScript(config));
    const files = {};
    for (const name of ['termify.css', 'termify-core.js', 'termify-app.js']) {
        const extension = path.extname(name);
        const target = `assets/${path.basename(name, extension)}.${sources[name].slice(0, 16)}${extension}`;
        const marker = extension === '.css' ? `<link rel="stylesheet" href="${name}">` : `<script src="${name}"></script>`;
        const replacement = extension === '.css' ? `<link rel="stylesheet" href="${target}">` : `<script src="${target}"></script>`;
        html = replaceOnce(html, marker, replacement);
        files[target] = buffers[name];
    }
    files['app.html'] = Buffer.from(html);
    for (const name of publicPages) files[name] = buffers[name];
    const manifest = { schemaVersion: 1, revision, siteOrigin: config.siteOrigin,
        supabaseProject: new URL(config.supabaseURL).hostname.split('.')[0],
        sources, requiredMigrations: migrations,
        files: Object.fromEntries(Object.entries(files).map(([name, value]) => [name, digest(value)])) };

    // Validate/read all inputs before replacing a previous local build.
    await rm(output, { recursive: true, force: true });
    await mkdir(path.join(output, 'assets'), { recursive: true });
    for (const [name, value] of Object.entries(files)) await writeFile(path.join(output, name), value);
    await writeFile(path.join(output, 'termify-release.json'), JSON.stringify(manifest, null, 2) + '\n');
    return { output, manifest };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const { output, manifest } = await buildWeb();
        console.log(`Web build: ${output}\nRevision: ${manifest.revision}\nRequired backend migrations: ${manifest.requiredMigrations.map(item => item.name).join(', ')}`);
        console.log('This command only creates local files. It does not publish or migrate the database.');
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
