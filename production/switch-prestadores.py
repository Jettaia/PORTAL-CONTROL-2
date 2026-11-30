"""Prepare and reload the Portal Control routes on the VPS, keeping the current Caddy process."""
import argparse
import base64
import fcntl
import hashlib
import json
from pathlib import Path
import re
import secrets
import subprocess
import time

from edge_config import prestadores_route_configs, tablet_migration_configs


EDGE = 'move-public-edge-caddy-1'
CADDYFILE = Path('/opt/move-public-edge/Caddyfile')
SNAPSHOTS = Path('/opt/jetta-chapa/data/runtime/prestadores-edge')
HOST = 'app.jettatransportes.com.br'
MODES = ('original', 'parallel', 'cutover', 'rollback')
TABLET_MODES = ('tablet-pilot', 'tablet-rollout')
PILOT_KEY = SNAPSHOTS / 'tablet-pilot.key'


def validate(config):
    subprocess.run(['docker', 'exec', '-i', EDGE, 'caddy', 'validate',
                    '--config', '-', '--adapter', 'caddyfile'], input=config, check=True)


def reload_edge():
    subprocess.run(['docker', 'kill', '--signal=USR1', EDGE], check=True, stdout=subprocess.DEVNULL)


def expect(path, status, location=None, body_marker=None):
    response = subprocess.check_output(['curl', '--silent', '--show-error', '--max-time', '4',
                                       '--resolve', f'{HOST}:443:127.0.0.1', '--include',
                                       f'https://{HOST}{path}'], text=True)
    head, _, body = response.partition('\n\n')
    actual = head.splitlines()[0].split()[1]
    headers = dict((name.lower(), value.strip()) for name, _, value in
                   (line.partition(':') for line in head.splitlines()[1:]))
    if actual != str(status) or headers.get('location') != location:
        raise RuntimeError(f'{path}: expected HTTP {status} {location or ""}, got {actual} {headers.get("location") or ""}')
    if location and status == 302 and headers.get('cache-control') != 'no-store':
        raise RuntimeError(f'{path}: temporary redirect is missing no-store')
    if body_marker and body_marker not in body:
        raise RuntimeError(f'{path}: unexpected response body')


def probe(mode):
    # Recovery must succeed even when the new upstream is unavailable.
    for prefix in ['/chapa'] if mode in ('original', 'rollback') else ['/chapa', '/prestadores']:
        expect(prefix+'/api/health', 200, body_marker='Portal Control')
        expect(prefix+'/api/auth/me', 401)
        expect(prefix+'/app.js', 200, body_marker=prefix+'/api/auth/login')

    if mode in ('cutover', *TABLET_MODES):
        source, destination = '/chapa', '/prestadores'
    elif mode == 'rollback':
        source, destination = '/prestadores', '/chapa'
    else:
        source = destination = None

    if source:
        for suffix in ['', '/', '/index.html']:
            query = '?qa=a%2Fb&next=2'
            expect(source+suffix+query, 302, destination+(suffix or '/')+query)
        expect(destination+'/', 200, body_marker=destination+'/app.js')
        expect(destination+'/tablet-pc05.html', 200, body_marker=destination+'/tablet-pc05.js')
    if mode in ('cutover', 'tablet-pilot'):
        expect('/chapa/tablet-pc05.html', 200, body_marker='/chapa/tablet-pc05.js')
    elif mode == 'tablet-rollout':
        expect('/chapa/tablet-pc05.html', 302, '/prestadores/migrar-tablet')
        expect('/chapa/tablet-pc05.html?voltar=1', 200, body_marker='/chapa/tablet-pc05.js')
    elif mode == 'rollback':
        expect('/prestadores/tablet-pc05.html', 302, '/chapa/tablet-pc05.html')
    else:
        expect('/chapa/', 200, body_marker='/chapa/app.js')
    if mode in ('parallel', 'cutover', *TABLET_MODES):
        expect('/prestadores', 200, body_marker='/prestadores/app.js')
        expect('/prestadores/', 200, body_marker='/prestadores/app.js')
    if mode == 'tablet-pilot':
        expect('/prestadores/migrar-tablet', 404)
        expect('/prestadores/migrar-tablet?piloto='+PILOT_KEY.read_text().strip(), 200,
               body_marker='Verificando a autorização deste tablet')
    elif mode == 'tablet-rollout':
        expect('/prestadores/migrar-tablet', 200, body_marker='Verificando a autorização deste tablet')


def await_probe(mode):
    for attempt in range(12):
        try:
            probe(mode)
            return
        except (RuntimeError, subprocess.CalledProcessError):
            if attempt == 11:
                raise
            time.sleep(1)


def prepare():
    before = CADDYFILE.read_bytes()
    command = json.loads(subprocess.check_output(['docker', 'inspect', EDGE,
                                                  '--format', '{{json .Config.Cmd}}'], text=True))
    if command != ['caddy', 'run', '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'] or not re.search(rb'(?m)^\s*admin off\s*$', before):
        raise RuntimeError('Unexpected Caddy startup configuration')
    probe('original')
    candidates = prestadores_route_configs(before.decode('utf-8'))
    configs = {'original': before, **{mode: value.encode('utf-8') for mode, value in candidates.items()}}
    for config in configs.values():
        validate(config)
    for mode, config in configs.items():
        save_config(mode, config)
    print('Prepared original, parallel, cutover and rollback configurations')


def save_config(mode, config):
    path = SNAPSHOTS / f'{mode}.conf'
    if path.exists():
        if path.read_bytes() != config:
            raise RuntimeError(f'Existing {mode} snapshot differs')
        return
    with path.open('xb') as target:
        target.write(config)
    path.chmod(0o600)


def prepare_tablets():
    cutover = (SNAPSHOTS / 'cutover.conf').read_bytes()
    if CADDYFILE.read_bytes() != cutover:
        raise RuntimeError('Prepare tablet migration from the verified portal cutover')
    html = subprocess.check_output(['docker', 'exec', EDGE, 'cat', '/config/portal-tablet-migration/tablet-migration.html'])
    scripts = re.findall(rb'<script>(.*?)</script>', html, re.S)
    if len(scripts) != 1:
        raise RuntimeError('Expected one inline script in the tablet migration page')
    script_hash = base64.b64encode(hashlib.sha256(scripts[0]).digest()).decode()
    if not PILOT_KEY.exists():
        with PILOT_KEY.open('x') as target:
            target.write(secrets.token_hex(16))
        PILOT_KEY.chmod(0o600)
    configs = tablet_migration_configs(cutover.decode(), PILOT_KEY.read_text().strip(), script_hash)
    for mode, config in configs.items():
        validate(config.encode())
        save_config(mode, config.encode())
    print('Prepared restricted tablet pilot and reversible tablet rollout')


def apply(mode):
    configs = {name: (SNAPSHOTS / f'{name}.conf').read_bytes() for name in MODES}
    for name in TABLET_MODES:
        candidate = SNAPSHOTS / f'{name}.conf'
        if candidate.exists():
            configs[name] = candidate.read_bytes()
    if mode not in configs:
        raise RuntimeError('Prepare tablet migration configurations first')
    before = CADDYFILE.read_bytes()
    previous_mode = next((name for name, config in configs.items() if config == before), None)
    if previous_mode is None:
        raise RuntimeError('The shared Caddyfile changed outside this rollout')
    proposed = configs[mode]
    if before != proposed:
        validate(proposed)
        if CADDYFILE.read_bytes() != before:
            raise RuntimeError('The shared Caddyfile changed while preparing the reload')
        try:
            CADDYFILE.write_bytes(proposed)  # Preserve the bind-mounted inode.
            reload_edge()
            await_probe(mode)
        except BaseException:
            if CADDYFILE.read_bytes() != proposed:
                raise RuntimeError('The shared Caddyfile changed during reload. Inspect before recovering.')
            recovery_mode = 'rollback' if mode == 'cutover' else previous_mode
            CADDYFILE.write_bytes(configs[recovery_mode])
            reload_edge()
            await_probe(recovery_mode)
            print(f'Restored {recovery_mode} after failed switch', flush=True)
            raise
    else:
        await_probe(mode)
    print(f'Portal Control route verified: {mode}', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('prepare', 'prepare-tablets', *MODES, *TABLET_MODES))
    args = parser.parse_args()
    SNAPSHOTS.mkdir(mode=0o700, exist_ok=True)
    with (SNAPSHOTS / 'switch.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args.mode == 'prepare':
            prepare()
        elif args.mode == 'prepare-tablets':
            prepare_tablets()
        else:
            apply(args.mode)
