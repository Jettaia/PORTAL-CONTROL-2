import fs from 'node:fs';
import path from 'node:path';
import {productionConfig} from './config.mjs';
import {createProductionApp} from './app.mjs';
import {withDb} from '../src/auth-db.js';
import {assertFinanceReady,assertContractExclusionReady,assertContractDepotChangeReady,assertDirectorReleaseReady,assertOvernightEntryReady,assertPointJustificationReady,clientesReady,contractContextReady,contractCustomersReady,providerCommentsReady} from '../pilot-local/runtime-config.mjs';

const privateConfig=JSON.parse(fs.readFileSync(process.env.CHAPA_CONFIG||'/run/secrets/chapa-runtime.json','utf8'));
const cfg=productionConfig(privateConfig);
cfg.publicRoot=path.resolve(process.env.CHAPA_PUBLIC_ROOT||`/app${cfg.basePath}-public`);
if(!fs.existsSync(path.join(cfg.publicRoot,'index.html')))throw Error('Assets de produção não preparados');
await withDb(cfg,async db=>{
 await assertFinanceReady(cfg,db);
 await assertContractExclusionReady(cfg,db);
 await assertContractDepotChangeReady(cfg,db);
 await assertDirectorReleaseReady(cfg,db);
 await assertOvernightEntryReady(cfg,db);
 await assertPointJustificationReady(cfg,db);
 cfg.prestadorComentarios=await providerCommentsReady(cfg,db);
 if(!cfg.prestadorComentarios)throw Error('Comentários de prestador pendentes: aplique a migração 56 antes de iniciar o portal.');
 if(!await clientesReady(cfg,db)||!await contractContextReady(cfg,db)||!await contractCustomersReady(db))throw Error('Cadastro de clientes pendente: aplique as migrações 49 a 51 antes de iniciar o portal.');
 const numbering=await db.query("SELECT 1 V FROM sys.key_constraints WHERE parent_object_id=OBJECT_ID('Operacao.Contratacao') AND name='UQ_PC04_DepositoNumero'");
 if(!numbering.length)throw Error('Schema de produção incompleto');
});
const server=createProductionApp(cfg).listen(cfg.port,'0.0.0.0');
await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
console.log('Portal Control: runtime de produção iniciado');
let stopping=false;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{if(stopping)return;stopping=true;server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),20000).unref();});
