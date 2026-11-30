import unittest
from edge_config import add_chapa_route, prestadores_route_configs, tablet_migration_configs
class Edge(unittest.TestCase):
 def test_domain_reference_in_another_proxy_is_preserved(self):
  original="app.jettatransportes.com.br {\n handle { reverse_proxy previous:3000 }\n}\nwww.ciadm.com.br {\n reverse_proxy https://app.jettatransportes.com.br {\n  header_up Host app.jettatransportes.com.br\n }\n}\n"
  result=add_chapa_route(original)
  self.assertEqual(result.count('handle /chapa/*'),1)
  self.assertIn('reverse_proxy https://app.jettatransportes.com.br {\n  header_up',result)
  self.assertIn('handle { reverse_proxy previous:3000 }',result)
 def test_existing_route_refused(self):
  with self.assertRaises(RuntimeError):add_chapa_route('app.jettatransportes.com.br {\n handle /chapa {}\n}')
class PrestadoresRouteTest(unittest.TestCase):
 def setUp(self):
  self.before=add_chapa_route('app.jettatransportes.com.br {\n    handle {\n        reverse_proxy move:3000\n    }\n}\n')

 def test_three_states_keep_unrelated_routes_and_transition_upstreams(self):
  configs=prestadores_route_configs(self.before)
  self.assertEqual(set(configs),{'parallel','cutover','rollback'})
  for text in configs.values():
   self.assertIn('reverse_proxy move:3000',text)
   self.assertIn('reverse_proxy chapa-api:3211',text)
   self.assertIn('reverse_proxy chapa-prestadores-api:3211',text)
   self.assertIn('path /prestadores /prestadores/*',text)
  self.assertNotIn('uri replace',configs['parallel'])
  self.assertIn('uri replace /chapa /prestadores 1',configs['cutover'])
  self.assertIn('not path /chapa/tablet-pc05.html',configs['cutover'])
  self.assertIn('uri replace /prestadores /chapa 1',configs['rollback'])
  self.assertNotIn('uri replace /chapa /prestadores',configs['rollback'])
  self.assertNotIn('uri replace /prestadores /chapa',configs['cutover'])

 def test_refuses_ambiguous_or_already_claimed_route(self):
  changed=self.before.replace('chapa-api:3211','other:3211')
  with self.assertRaises(RuntimeError):prestadores_route_configs(changed)
  with self.assertRaises(RuntimeError):prestadores_route_configs(self.before+'\n# /prestadores\n')

class TabletMigrationRouteTest(unittest.TestCase):
 def setUp(self):
  original=add_chapa_route('app.jettatransportes.com.br {\n    handle {\n        reverse_proxy move:3000\n    }\n}\n')
  self.before=prestadores_route_configs(original)['cutover']

 def test_pilot_and_rollout_share_validation_and_keep_old_api(self):
  key='a'*32
  configs=tablet_migration_configs(self.before,key,'b'*43+'=')
  self.assertIn(f'query piloto={key}',configs['tablet-pilot'])
  self.assertIn(f'header X-Jetta-Tablet-Pilot {key}',configs['tablet-pilot'])
  self.assertNotIn('/prestadores/migrar-tablet 302',configs['tablet-pilot'])
  self.assertNotIn(key,configs['tablet-rollout'])
  self.assertIn('not query voltar=1',configs['tablet-rollout'])
  for text in configs.values():
   self.assertIn('method POST',text)
   self.assertIn('header Origin https://app.jettatransportes.com.br',text)
   self.assertIn('rewrite /chapa/api/pc05/tablet/status',text)
   self.assertIn('Path=/prestadores/api/pc05/tablet;',text)
   self.assertIn('reverse_proxy move:3000',text)

 def test_rejects_non_cutover_config_and_invalid_key(self):
  with self.assertRaises(RuntimeError):tablet_migration_configs(self.before,'bad','b'*43+'=')
  with self.assertRaises(RuntimeError):tablet_migration_configs(self.before.replace('@portal_chapa_document','@changed'),'a'*32,'b'*43+'=')

if __name__=='__main__':unittest.main()
