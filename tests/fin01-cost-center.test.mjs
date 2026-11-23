import test from 'node:test';
import assert from 'node:assert/strict';
import odbc from 'odbc';
import {catalog} from '../src/fin01.js';

test('catálogo financeiro seleciona centro de custo mantendo escopo de gestor',async t=>{
 const depot={DepositoId:1,Nome:'Depósito Norte',CentroCusto:'CC-001'},queries=[],queue=[[],[{UsuarioId:7,Gestor:1}],[depot],[]];
 t.mock.method(odbc,'connect',async()=>({query:async sql=>{queries.push(sql);return queue.shift();},beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},close:async()=>{}}));
 const result=await catalog({},7);
 assert.match(queries[2],/SELECT DISTINCT d\.DepositoId,d\.Nome,d\.CentroCusto FROM/);
 assert.match(queries[2],/fd.UsuarioId=7/);assert.match(queries[2],/fd.RevogadoEmUtc IS NULL/);
 assert.deepEqual(result.depositos,[depot]);assert.equal(result.podeOperar,false);assert.equal(queue.length,0);
});
