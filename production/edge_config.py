import re

CHAPA_ROUTE = """
    # Portal Control: isolated prefix and private upstream.
    handle /chapa {
        redir /chapa/ 308
    }
    handle /chapa/* {
        reverse_proxy chapa-api:3211
    }
"""


def add_chapa_route(before):
    marker='app.jettatransportes.com.br {'
    if 'handle /chapa' in before:raise RuntimeError('Chapa route already exists')
    pattern=r'(?m)^'+re.escape(marker)+r'$'
    if len(re.findall(pattern,before))!=1:raise RuntimeError('Ambiguous host configuration')
    return re.sub(pattern,lambda _:marker+CHAPA_ROUTE,before,count=1)


def prestadores_route_configs(before):
    if before.count(CHAPA_ROUTE) != 1 or '/prestadores' in before:
        raise RuntimeError('Expected one original Chapa route and an available Prestadores prefix')

    paths = {'chapa': 'chapa-api', 'prestadores': 'chapa-prestadores-api'}

    def portal_route(name, redirect_to=None):
        proxy = f'reverse_proxy {paths[name]}:3211'
        if redirect_to is None:
            handlers = f'        {proxy}\n'
        else:
            # Existing paired tablets have a cookie scoped to the old Chapa API.
            keep_paired_tablet = '            not path /chapa/tablet-pc05.html\n' if name == 'chapa' else ''
            handlers = f'''        @portal_{name}_document {{
            method GET HEAD
            path_regexp ^/{name}(/[^/]+[.]html|/?)$
{keep_paired_tablet}        }}
        @portal_{name}_bare path /{name}
        handle @portal_{name}_document {{
            route {{
                rewrite @portal_{name}_bare /{name}/
                uri replace /{name} /{redirect_to} 1
                header Cache-Control "no-store"
                redir * {{uri}} 302
            }}
        }}
        handle {{
            {proxy}
        }}
'''
        return f'''\n    @portal_{name} path /{name} /{name}/*
    handle @portal_{name} {{
{handlers}    }}
'''

    return {
        'parallel': before.replace(CHAPA_ROUTE, CHAPA_ROUTE + portal_route('prestadores')),
        'cutover': before.replace(CHAPA_ROUTE, portal_route('chapa', 'prestadores') + portal_route('prestadores')),
        'rollback': before.replace(CHAPA_ROUTE, CHAPA_ROUTE + portal_route('prestadores', 'chapa')),
    }


def tablet_migration_configs(cutover, pilot_key, script_hash):
    old_portal = '    handle @portal_chapa {\n        @portal_chapa_document {'
    new_portal = '    handle @portal_prestadores {\n        reverse_proxy chapa-prestadores-api:3211\n'
    if cutover.count(old_portal) != 1 or cutover.count(new_portal) != 1 or '/prestadores/migrar-tablet' in cutover:
        raise RuntimeError('Expected the unmodified portal cutover configuration')
    if not re.fullmatch(r'[a-f0-9]{32}', pilot_key) or not re.fullmatch(r'[A-Za-z0-9+/]{43}=', script_hash):
        raise RuntimeError('Invalid pilot key or script hash')

    def render(pilot):
        gate_post = f'            header X-Jetta-Tablet-Pilot {pilot_key}\n' if pilot else ''
        gate_page = f'            query piloto={pilot_key}\n' if pilot else ''
        bridge = f'''        @portal_tablet_migration {{
            method POST
            path /chapa/api/pc05/tablet/migrar-endereco
            header Origin https://app.jettatransportes.com.br
            header X-Jetta-Request web
{gate_post}        }}
        handle @portal_tablet_migration {{
            reverse_proxy chapa-api:3211 {{
                method GET
                rewrite /chapa/api/pc05/tablet/status
                header_down Set-Cookie "; Path=/chapa/api/pc05/tablet;" "; Path=/prestadores/api/pc05/tablet;"
            }}
        }}
'''
        forward_tablet = '''        @portal_tablet_moved {
            method GET HEAD
            path /chapa/tablet-pc05.html
            not query voltar=1
        }
        handle @portal_tablet_moved {
            header Cache-Control "no-store"
            redir * /prestadores/migrar-tablet 302
        }
'''
        landing = f'''        @portal_tablet_migration_page {{
            method GET HEAD
            path /prestadores/migrar-tablet
{gate_page}        }}
        handle @portal_tablet_migration_page {{
            root * /config/portal-tablet-migration
            rewrite * /tablet-migration.html
            header Cache-Control "no-store"
            header Referrer-Policy "no-referrer"
            header X-Content-Type-Options "nosniff"
            header Content-Security-Policy "default-src 'none'; script-src 'sha256-{script_hash}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"
            file_server
        }}
'''
        old_prefix, old_document = old_portal.split('\n', 1)
        new_prefix, new_fallback = new_portal.split('\n', 1)
        return cutover.replace(old_portal, old_prefix+'\n'+bridge+('' if pilot else forward_tablet)+old_document).replace(
            new_portal, new_prefix+'\n'+landing+new_fallback)

    return {'tablet-pilot': render(True), 'tablet-rollout': render(False)}
