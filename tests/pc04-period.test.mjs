import test from 'node:test';
import assert from 'node:assert/strict';
import odbc from 'odbc';
import {list,exportData} from '../src/pc04.js';
test('PC04 período inclusivo, aberto e igual chega a listagem e exportação sem perder paginação',async t=>{
 for(const filters of [{inicio:'2026-11-01',fim:'2026-11-09'},{inicio:'2026-11-09'},{fim:'2026-11-09'},{inicio:'2026-11-09',fim:'2026-11-09'},{}]){
  const queries=[],queue=[[],[{UsuarioId:1,Adm:1}],[]];t.mock.method(odbc,'connect',async()=>({query:async sql=>{queries.push(sql);return queue.shift();},beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},close:async()=>{}}));
  await list({},1,'99',filters);const sql=queries.at(-1);assert.match(sql,/c.ContratacaoId<99/);if(filters.inicio)assert.ok(sql.includes("c.DataServico>='"+filters.inicio+"'"));if(filters.fim)assert.ok(sql.includes("c.DataServico<='"+filters.fim+"'"));
  queue.push([],[{UsuarioId:1,Adm:1}],[]);const report=await exportData({},1,filters);assert.ok(!queries.at(-1).includes('c.ContratacaoId<'));assert.deepEqual(report.filtros,filters);if(filters.inicio)assert.ok(report.filtrosTexto.includes('Serviço desde: '+filters.inicio.split('-').reverse().join('/')));if(filters.fim)assert.ok(report.filtrosTexto.includes('Serviço até: '+filters.fim.split('-').reverse().join('/')));t.mock.restoreAll();
 }
});
test('PC04 período inválido não abre SQL',async t=>{t.mock.method(odbc,'connect',()=>{assert.fail('Não consultar SQL');});for(const f of [{inicio:'2026-02-30'},{fim:'2026-13-01'},{inicio:'2026-11-10',fim:'2026-11-09'},{inicio:['2026-11-01','2026-11-02']}]){await assert.rejects(()=>list({},1,undefined,f),e=>e.status===400&&e.message!=='CAMPOS_INVALIDOS');await assert.rejects(()=>exportData({},1,f),e=>e.status===400&&e.message!=='CAMPOS_INVALIDOS');}});

test('PC04 período da contagem fica no histórico autorizado, separado da lista e do total em reais',async t=>{
 const queries=[];
 const db={query:async sql=>{
  queries.push(sql);
  if(sql.startsWith('SELECT u.UsuarioId'))return [{UsuarioId:7,Financeiro:1}];
  if(sql.startsWith('WITH ConsultaTotal'))return [{ContratacaoId:80,NoEscopoOperacional:1,TotalContratacoesPrestador:2,TotalContratacoesComProblemaPonto:1,ValorTotal:'180.00'}];
  return [];
 },beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},close:async()=>{}};
 t.mock.method(odbc,'connect',async()=>db);
 const result=await list({},7,'99',{periodoContagem:'30',depositoId:'1',inicio:'2026-11-15'});
 const sql=queries.at(-1),[page,history]=sql.split('OUTER APPLY(SELECT COUNT(*) Total');
 assert.equal(result.valorTotal,'180.00');
 assert.equal(result.registros[0].TotalContratacoesPrestador,2);
 assert.equal(result.registros[0].TotalContratacoesComProblemaPonto,1);
 assert.match(page,/c\.DataServico>='2026-11-15'/);
 assert.match(page,/c\.ContratacaoId<99/);
 assert.doesNotMatch(page,/h\.DataServico/);
 assert.match(history,/h\.PrestadorId=pagina\.PrestadorId/);
 assert.match(history,/COUNT\(CASE WHEN \(h\.EntradaOrigem='TOKEN'.+>1800\) OR \(h\.SaidaOrigem='TOKEN'.+>1800\) THEN 1 END\)/);
 assert.match(history,/h\.Status<>'CANCELADA'/);
 assert.match(history,/h\.Status='LIBERADA'/);
 assert.match(history,/uf\.UsuarioId=7 AND uf\.DepositoId=h\.DepositoId AND uf\.RevogadoEmUtc IS NULL/);
 assert.match(history,/h\.DataServico BETWEEN DATEADD\(day,-29,/);
 assert.doesNotMatch(history,/h\.DepositoId=1|2026-11-15|h\.ContratacaoId<99/);
 const before=queries.length;
 for(const periodoContagem of ['60',['15','30'],'6m inválido']){
  await assert.rejects(()=>list({},7,undefined,{periodoContagem}),{status:400,message:'FILTRO_INVALIDO'});
 }
 assert.equal(queries.length,before);
});
