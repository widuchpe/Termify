"""Package only files in the generated release manifest, never the hosting backend."""
import hashlib
import json
import pathlib
import zipfile

root = pathlib.Path(__file__).resolve().parents[1]
web = root / 'dist/web'
manifest = json.loads((web / 'termify-release.json').read_text())
files = {}
for name, expected in manifest['files'].items():
    target = (web / name).resolve()
    if not target.is_relative_to(web.resolve()):
        raise ValueError('Invalid path in release manifest')
    data = target.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError('Stale build: run build:web again')
    files[name] = data
files['termify-release.json'] = (web / 'termify-release.json').read_bytes()
archive = root / 'dist' / ('termify-web-' + manifest['revision'] + '.zip')
with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED) as package:
    for name in sorted(files):
        info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o100644 << 16
        package.writestr(info, files[name])
print(archive)
print('Backend migration must be verified before publishing app.html.')
