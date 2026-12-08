const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');

const buildModule = import('../scripts/build-web.mjs');

async function fixture(t) {
    const tools = await buildModule;
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'termify-shared-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    await fs.mkdir(path.join(root, 'Termify'));
    await fs.mkdir(path.join(root, 'Backend'));
    for (const name of [...tools.sharedFiles, ...tools.publicPages]) {
        await fs.copyFile(path.join(tools.projectRoot, 'Termify', name), path.join(root, 'Termify', name));
    }
    const config = JSON.parse(await fs.readFile(path.join(root, 'Termify/termify-config.json'), 'utf8'));
    for (const name of config.requiredMigrations) {
        await fs.copyFile(path.join(tools.projectRoot, 'Backend', name + '.sql'), path.join(root, 'Backend', name + '.sql'));
    }
    return { ...tools, root, config };
}

test('website uses the exact iOS scripts/styles and one public backend configuration', async t => {
    const { buildWeb, root, config, digest } = await fixture(t);
    const { output, manifest } = await buildWeb({ root });
    const html = await fs.readFile(path.join(output, 'app.html'), 'utf8');
    assert.ok(!html.includes('<!-- TERMIFY_PUBLIC_CONFIG -->'));
    const bootstrap = html.match(/<script>(window.TermifyConfig = Object.freeze\(.*?\);)<\/script>/s)[1];
    const context = { window: {} };
    vm.runInNewContext(bootstrap, context);
    assert.equal(context.window.TermifyConfig.siteOrigin, config.siteOrigin);
    assert.equal(context.window.TermifyConfig.supabaseAnonKey, config.supabaseAnonKey);
    assert.ok(Object.isFrozen(context.window.TermifyConfig));
    for (const name of ['termify.css', 'termify-core.js', 'termify-app.js']) {
        const source = await fs.readFile(path.join(root, 'Termify', name));
        const target = Object.keys(manifest.files).find(file => file.startsWith('assets/' + name.replace(/\.[^.]+$/, '') + '.'));
        assert.ok(target);
        assert.ok(html.includes(target));
        assert.deepEqual(await fs.readFile(path.join(output, target)), source);
        assert.equal(manifest.files[target], digest(source));
    }
    assert.ok(html.indexOf('window.TermifyConfig') < html.indexOf('assets/termify-core.'));
    assert.deepEqual(Object.keys(manifest.files).filter(name => /\.(php|sql|swift|json)$/.test(name)), []);
});

test('build is reproducible and a shared edit changes web asset and revision', async t => {
    const { buildWeb, root } = await fixture(t);
    const first = await buildWeb({ root });
    const second = await buildWeb({ root });
    assert.deepEqual(second.manifest, first.manifest);
    await fs.appendFile(path.join(root, 'Termify/termify.css'), '\n/* shared update */\n');
    const third = await buildWeb({ root });
    assert.notEqual(third.manifest.revision, first.manifest.revision);
    assert.notEqual(third.manifest.sources['termify.css'], first.manifest.sources['termify.css']);
    assert.equal(third.manifest.sources['termify-app.js'], first.manifest.sources['termify-app.js']);
});

test('missing configuration marker fails before overwriting the previous build', async t => {
    const { buildWeb, root } = await fixture(t);
    const { output } = await buildWeb({ root });
    const before = await fs.readFile(path.join(output, 'app.html'));
    const input = path.join(root, 'Termify/app.html');
    await fs.writeFile(input, (await fs.readFile(input, 'utf8')).replace('<!-- TERMIFY_PUBLIC_CONFIG -->', ''));
    await assert.rejects(buildWeb({ root }), /exactly one resource marker/);
    assert.deepEqual(await fs.readFile(path.join(output, 'app.html')), before);
});

test('public config rejects privileged keys, mismatched projects and extra secrets', async t => {
    const { validateConfig, config } = await fixture(t);
    const token = payload => 'header.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.signature';
    assert.throws(() => validateConfig({ ...config, supabaseAnonKey: token({ role: 'service_role', ref: 'private' }) }), /anon role/);
    assert.throws(() => validateConfig({ ...config, supabaseAnonKey: token({ role: 'anon', ref: 'other-project' }) }), /match/);
    assert.throws(() => validateConfig({ ...config, smsSecret: 'private' }), /documented keys/);
    assert.throws(() => validateConfig({ ...config, siteOrigin: 'https://termify.com.pl/app.html' }), /origin/);
});

test('all packaged legal and marketing links point to existing local pages', async t => {
    const { buildWeb, root } = await fixture(t);
    const { output, manifest } = await buildWeb({ root });
    for (const name of Object.keys(manifest.files).filter(name => name.endsWith('.html'))) {
        const html = await fs.readFile(path.join(output, name), 'utf8');
        for (const match of html.matchAll(/href=["']([a-z-]+\.html)(?:[?#][^"']*)?["']/g)) {
            assert.ok(manifest.files[match[1]], `${name} links to missing ${match[1]}`);
        }
    }
});
