"""Add or remove only the gallery site on the local Caddy admin API."""
import argparse
import json
from pathlib import Path
import subprocess
from urllib.request import build_opener, ProxyHandler, Request

DOMAIN = 'pic.undownding.dev'
API = 'http://127.0.0.1:2019/config/'
client = build_opener(ProxyHandler({}))


def adapted(text):
    result = subprocess.run(
        ['/usr/bin/caddy', 'adapt', '--adapter', 'caddyfile', '--config', '-'],
        input=text, capture_output=True, text=True, check=True, cwd='/etc/caddy')
    return json.loads(result.stdout)


def apply(remove):
    system = Path('/etc/caddy/Caddyfile').read_text()
    extra = Path(__file__).with_name(DOMAIN + '.caddy').read_text()
    base = adapted(system)
    if DOMAIN in json.dumps(base):
        if remove:
            raise SystemExit('Site is already managed by the system Caddyfile.')
        print('System Caddyfile already includes this domain.')
        return
    combined = adapted(system + '\n' + extra)
    standalone = adapted(extra)['apps']
    assert set(standalone) == {'http', 'tls'}
    server, = standalone['http']['servers'].values()
    route, = server['routes']
    assert server['listen'] == [':443'] and route['match'] == [{'host': [DOMAIN]}]
    policy, = standalone['tls']['automation']['policies']
    assert policy['subjects'] == [DOMAIN]

    with client.open(API, timeout=10) as response:
        current = json.load(response)
        etag = response.headers['ETag']
    expected, target = (combined, base) if remove else (base, combined)
    if current == target:
        print('Configuration already active.')
        return
    if not etag or current != expected:
        raise SystemExit('Runtime differs from the expected Caddyfile. No changes applied.')
    req = Request(API, data=json.dumps(target).encode(), method='POST',
                  headers={'Content-Type': 'application/json', 'If-Match': etag})
    with client.open(req, timeout=45) as response:
        print('Caddy applied configuration, status', response.status)
    with client.open(API, timeout=10) as response:
        if json.load(response) != target:
            raise SystemExit('Verification failed. Inspect Caddy state.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--remove', action='store_true')
    apply(parser.parse_args().remove)
