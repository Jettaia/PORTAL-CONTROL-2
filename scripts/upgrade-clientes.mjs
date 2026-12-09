import assert from 'node:assert/strict';
import fs from 'node:fs';
import {targetGuard} from '../pilot-local/build-schema.mjs';
import {connectPilot} from '../pilot-local/database.mjs';
import {backupAndVerify, snapshot} from '../pilot-local/recovery.mjs';
import {clientesReady, pilotConfig} from '../pilot-local/runtime-config.mjs';
import {verifyPilotDatabase} from '../src/pilot-target.js';

const privateConfig = JSON.parse(fs.readFileSync(new URL('../secrets/pilot-local/runtime.json', import.meta.url), 'utf8'));
const cfg = pilotConfig(privateConfig);
assert.match(cfg.server, /^(localhost|\.)(\\[A-Za-z0-9_]+)?$/i, 'A migração exige a instância local.');
assert.ok(cfg.pc01 && cfg.pc02, 'Os cadastros do piloto precisam estar habilitados.');

const db = await connectPilot(cfg.database, cfg.server);
try {
  await verifyPilotDatabase(cfg, db);
  if (await clientesReady(cfg, db)) {
    console.log('O esquema de clientes já está aplicado.');
  } else {
    await backupAndVerify(privateConfig);
    await db.query('SET XACT_ABORT ON; SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;');
    await db.beginTransaction();
    try {
      const before = await snapshot(db);
      const sql = fs.readFileSync(new URL('../pilot-local/clientes.sql', import.meta.url), 'utf8')
        .replace('/*PILOT_GUARD*/', `IF NOT (${targetGuard}) THROW 55900,N'Destino do piloto recusado',1;`);
      for (const batch of sql.split(/^\s*GO\s*$/im).filter(value => value.trim())) await db.query(batch);
      assert.ok(await clientesReady(cfg, db), 'O esquema de clientes precisa estar completo.');
      const after = new Map((await snapshot(db)).map(table => [table.table, table]));
      for (const table of before) assert.deepEqual(after.get(table.table), table, `Tabela preservada: ${table.table}`);
      await db.commit();
      console.log(JSON.stringify({status: 'PASS', clientesPronto: true, tabelasPreservadas: before.length, backupVerificado: true}));
    } catch (error) {
      try { await db.rollback(); } catch { /* SQL Server may already have rolled back. */ }
      throw error;
    }
  }
} finally {
  await db.close();
}
