import test from 'node:test';
import assert from 'node:assert/strict';
import {financeWorkbook,financeReportHtml} from '../src/fin01-export.js';
const report={geradoEm:'09/11/2026 12:00:00 (Brasília)',quantidade:1,total:'100.25',filtrosTexto:'Situação: Pago',registros:[{Numero:'7',Prestador:'=SOMA(1;1) <b>Teste</b>',Deposito:'Floripa',CentroCusto:'CC-19',Clientes:[{Nome:'Ágora & Filhos'},{Nome:'Mercado <Sul>'}],Tipo:'Limpeza',DataServico:'2026-11-09',ValorLiberado:'100.25',LiberadoEmUtc:'2026-11-09T01:30:00.0000000',Situacao:'PAGO'}]};
function entries(buffer){const files={};let i=0;while(buffer.readUInt32LE(i)===0x04034b50){const size=buffer.readUInt32LE(i+18),n=buffer.readUInt16LE(i+26),e=buffer.readUInt16LE(i+28),s=i+30+n+e;files[buffer.subarray(i+30,i+30+n).toString()]=buffer.subarray(s,s+size).toString();i=s+size;}return files;}
test('finance workbook uses financial columns, currency, service date, Brasília release and translated states',()=>{
 const files=entries(financeWorkbook(report)),sheet=files['xl/worksheets/sheet1.xml'];
 assert.match(files['xl/workbook.xml'],/name="Financeiro"/);
 for(const text of ['Relatório financeiro de contratações','Centro de custo','Clientes','Atividade','Valor (R$)','Liberação','Situação','Limpeza','Pago','CC-19','Ágora &amp; Filhos, Mercado &lt;Sul&gt;'])assert.ok(sheet.includes(text),text);
 assert.match(sheet,/<c r="H6"[^>]*><v>100[.]25<\/v>/);assert.match(sheet,/<c r="H7"[^>]*><v>100[.]25<\/v>/);
 assert.match(sheet,/<c r="G6"[^>]*><v>\d+<\/v>/);assert.match(sheet,/<c r="I6"[^>]*><v>[\d.]+<\/v>/);
 assert.match(sheet,/<autoFilter ref="A5:J6"/);assert.equal((sheet.match(/<col /g)||[]).length,10);
 assert.ok(!sheet.includes('<f>'));assert.ok(sheet.includes('&lt;b&gt;Teste&lt;/b&gt;'));assert.ok(!sheet.includes('Gestor responsável'));
});
test('finance PDF HTML preserves financial fields and escapes values',()=>{
 const html=financeReportHtml(report);assert.equal((html.match(/<th scope=/g)||[]).length,10);
 for(const text of ['Relatório financeiro de contratações','Centro de custo','Clientes','CC-19','Ágora &amp; Filhos, Mercado &lt;Sul&gt;','Atividade','Valor (R$)','Liberação','08/11/2026 22:30:00','Pago','R$ 100,25','&lt;b&gt;Teste&lt;/b&gt;'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('<b>Teste</b>'));assert.ok(!html.includes('Gestor responsável'));
});
test('finance exports display the estimated value and status before release',()=>{
 const estimate={...report.registros[0],Situacao:'PRE_LIBERADO',ValorLiberado:null,ValorExibido:'300.75',LiberadoEmUtc:null};
 const forecast={...report,registros:[estimate],total:'300.75',filtrosTexto:'Situação: Pré-liberadas e aguardando pagamento'};
 const sheet=entries(financeWorkbook(forecast))['xl/worksheets/sheet1.xml'];
 assert.match(sheet,/<c r="H6"[^>]*><v>300[.]75<\/v>/);assert.match(sheet,/Pré-liberado/);
 const html=financeReportHtml(forecast);
 assert.match(html,/Pré-liberado/);assert.match(html,/R\$ 300,75/);
});
