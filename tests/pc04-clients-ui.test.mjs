import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';

test('Nova contratação: clicar no nome marca e desmarca o cliente com a lista aberta', async t => {
 const app = express();
 app.use(express.static('public'));
 const server = app.listen(0, '127.0.0.1');
 await new Promise(resolve => server.once('listening', resolve));
 t.after(() => server.close());

 const browser = await chromium.launch({channel: process.platform === 'win32' ? 'msedge' : undefined});
 t.after(() => browser.close());
 const page = await browser.newPage({locale: 'pt-BR'});
 page.setDefaultTimeout(4000);
 const responses = {
  '/api/auth/me': {
   usuario: {id: 1, nome: 'Operador de teste', perfil: 'ADMIN', funcoes: ['ADMIN'], pc04: true},
   mfa: {necessarioParaAcoesSensiveis: false}
  },
  '/api/pc04/catalogo': {
   podeOperar: true,
   depositos: [{DepositoId: 1, Nome: 'Depósito de teste'}],
   tipos: [],
   prestadores: [],
   gestores: [],
   clientesMultiplos: true,
   clientes: [
    {DepositoId: 1, ClienteId: 1, Nome: 'Três Corações'},
    {DepositoId: 1, ClienteId: 2, Nome: 'Outro cliente'}
   ]
  }
 };
 await page.route('**/api/**', route => {
  const {pathname} = new URL(route.request().url());
  return route.fulfill({json: responses[pathname] ?? {registros: []}});
 });

 await page.goto(`http://127.0.0.1:${server.address().port}/#contratacoes`);
 await page.getByRole('button', {name: 'Nova contratação', exact: true}).click();
 const picker = page.locator('.pc04-client-picker details');
 const summary = picker.locator('summary');
 await summary.click();

 const name = picker.getByText('Três Corações', {exact: true});
 const checkbox = picker.getByRole('checkbox', {name: 'Três Corações', exact: true});
 const other = picker.getByRole('checkbox', {name: 'Outro cliente', exact: true});
 await name.click();
 assert.equal(await picker.evaluate(element => element.open), true);
 assert.equal(await checkbox.isChecked(), true);

 await other.click();
 assert.equal(await summary.textContent(), '2 clientes selecionados');
 await name.click();
 assert.equal(await checkbox.isChecked(), false);
 assert.equal(await other.isChecked(), true);
 assert.equal(await summary.textContent(), '1 cliente selecionado');

 await page.locator('#pc04_valor').click();
 assert.equal(await picker.evaluate(element => element.open), false);
});
