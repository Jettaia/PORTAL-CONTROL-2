import assert from 'node:assert/strict';
import fs from 'node:fs';
import {targetGuard} from '../pilot-local/build-schema.mjs';
import {connectPilot} from '../pilot-local/database.mjs';
import {backupAndVerify, snapshot} from '../pilot-local/recovery.mjs';
import {clientesReady, contractContextReady, contractCustomersReady, pilotConfig} from '../pilot-local/runtime-config.mjs';
import {verifyPilotDatabase} from '../src/pilot-target.js';

const privateConfig = JSON.parse(fs.readFileSync(new URL('../secrets/pilot-local/runtime.json',import.meta.url),'utf8'));
const cfg = pilotConfig(privateConfig);
assert.match(cfg.server,/^(localhost|\.)(\\[A-Za-z0-9_]+)?$/i,'A migração exige a instância local.');
assert.ok(cfg.pc04,'Contratações precisam estar habilitadas.');

const db = await connectPilot(cfg.database,cfg.server);
try {
  await verifyPilotDatabase(cfg,db);
  cfg.clientes = await clientesReady(cfg,db);
  assert.ok(cfg.clientes,'Aplique primeiro o cadastro de clientes.');
  if (await contractContextReady(cfg,db)&&await contractCustomersReady(db)) {
    console.log('O esquema de clientes e observação da contratação já está aplicado.');
  } else {
    await backupAndVerify(privateConfig);
    await db.query('SET XACT_ABORT ON; SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;');
    await db.beginTransaction();
    try {
      const before = await snapshot(db);
      for(const file of ['contract-context.sql','contract-customers.sql']){
        const sql=fs.readFileSync(new URL('../pilot-local/'+file,import.meta.url),'utf8')
          .replace('/*PILOT_GUARD*/',`IF NOT (${targetGuard}) THROW 55900,N'Destino do piloto recusado',1;`);
        for(const batch of sql.split(/^\s*GO\s*$/im).filter(value=>value.trim()))await db.query(batch);
      }
      assert.ok(await contractContextReady(cfg,db),'O esquema da contratação precisa estar completo.');
      assert.ok(await contractCustomersReady(db),'O esquema de seleção múltipla precisa estar completo.');
      const [missing]=await db.query(`SELECT COUNT(*) N FROM Operacao.ContratacaoContexto x
       WHERE x.ClienteId IS NOT NULL AND NOT EXISTS(SELECT 1 FROM Operacao.ContratacaoCliente c WHERE c.ContratacaoId=x.ContratacaoId AND c.ClienteId=x.ClienteId)`);
      assert.equal(Number(missing.N),0,'Os vínculos anteriores precisam ser preservados.');
      const after = new Map((await snapshot(db)).map(table=>[table.table,table]));
      for (const table of before) assert.deepEqual(after.get(table.table),table,`Tabela preservada: ${table.table}`);
      await db.commit();
      console.log(JSON.stringify({status:'PASS',tabelasPreservadas:before.length,backupVerificado:true}));
    } catch (error) {
      try { await db.rollback(); } catch { /* SQL Server pode já ter revertido a transação. */ }
      throw error;
    }
  }
} finally {
  await db.close();
}
