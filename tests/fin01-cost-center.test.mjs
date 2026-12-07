import test from 'node:test';
import assert from 'node:assert/strict';
import odbc from 'odbc';
import {catalog} from '../src/fin01.js';

test('catálogo financeiro traz centro de custo para o perfil Financeiro',async t=>{
 const depot={DepositoId:1,Nome:'Depósito Norte',CentroCusto:'CC-001'},queries=[],queue=[[],[{UsuarioId:7,Financeiro:1}],[depot],[]];
 t.mock.method(odbc,'connect',async()=>({query:async sql=>{queries.push(sql);return queue.shift();},beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},close:async()=>{}}));
 const result=await catalog({},7);
 assert.match(queries[2],/SELECT DISTINCT d\.DepositoId,d\.Nome,d\.CentroCusto FROM/);
 assert.deepEqual(result.depositos,[depot]);assert.equal(result.podeOperar,true);assert.equal(queue.length,0);
});
