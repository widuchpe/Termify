"""Read public website files and check the read-only staff availability API.

No login, customer data query, migration, upload or reservation is performed.
Snapshots are written under ignored dist/audit for manual comparison.
"""
import hashlib
import json
import pathlib
import re
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / 'Termify/termify-config.json').read_text())
OUTPUT = ROOT / 'dist/audit'
OUTPUT.mkdir(parents=True, exist_ok=True)
MAX_BYTES = 3_000_000


def sha(value):
    return hashlib.sha256(value).hexdigest()


def fetch(url, data=None, headers=None):
    request = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(request, timeout=15) as response:
        value = response.read(MAX_BYTES + 1)
        if len(value) > MAX_BYTES:
            raise ValueError('Response exceeds the public-file size limit')
        return value


report = {'origin': CONFIG['siteOrigin'], 'files': [], 'backend': {}, 'published': False}
for name in ['app.html', 'index.html', 'blog.html', 'prywatnosc.html', 'regulamin.html']:
    try:
        live = fetch(CONFIG['siteOrigin'] + '/' + name)
        (OUTPUT / name).write_bytes(live)
        local = (ROOT / 'Termify' / name).read_bytes()
        text = live.decode('utf-8')
        item = {'file': name, 'liveSHA256': sha(live), 'localSHA256': sha(local),
                'sameTextIgnoringLineEndings': text.splitlines() == local.decode('utf-8').splitlines()}
        if name == 'app.html':
            inline_origin = re.search(r"const SUPABASE_URL\s*=\s*['\"]([^'\"]+)", text)
            inline_key = re.search(r"const SUPABASE_ANON\s*=\s*['\"]([^'\"]+)", text)
            generated_config = re.search(r'window.TermifyConfig\s*=\s*Object.freeze\((\{.*?\})\);', text)
            if generated_config:
                live_config = json.loads(generated_config.group(1))
                item['sameBackendProject'] = live_config.get('supabaseURL') == CONFIG['supabaseURL']
                item['samePublicKey'] = live_config.get('supabaseAnonKey') == CONFIG['supabaseAnonKey']
            else:
                item['sameBackendProject'] = bool(inline_origin and inline_origin.group(1) == CONFIG['supabaseURL'])
                item['samePublicKey'] = bool(inline_key and inline_key.group(1) == CONFIG['supabaseAnonKey'])
            item['inlineLegacyApp'] = inline_origin is not None
        report['files'].append(item)
    except Exception as error:
        report['files'].append({'file': name, 'error': str(error)})

# This function only returns public staff names. Zero UUIDs do not address a salon.
try:
    body = json.dumps({'p_salon': '00000000-0000-0000-0000-000000000000',
                       'p_service': '00000000-0000-0000-0000-000000000000'}).encode()
    fetch(CONFIG['supabaseURL'] + '/rest/v1/rpc/booking_staff', body,
          {'apikey': CONFIG['supabaseAnonKey'], 'Authorization': 'Bearer ' + CONFIG['supabaseAnonKey'], 'Content-Type': 'application/json'})
    report['backend']['staffReadAPIAvailable'] = True
except urllib.error.HTTPError as error:
    report['backend'] = {'staffReadAPIAvailable': False, 'httpStatus': error.code}
except Exception as error:
    report['backend'] = {'staffReadAPIAvailable': False, 'error': str(error)}
report['backend']['writeAPIAndRLSVerified'] = False
report['backend']['requiredMigrations'] = CONFIG['requiredMigrations']
(OUTPUT / 'comparison.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
print(json.dumps(report, indent=2, ensure_ascii=False))
