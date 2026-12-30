import {pilotDatabase} from '../src/pilot-target.js';
export async function providerCommentsReady(cfg,db){
 if(!cfg.pc03)return false;
 const [row]=await db.query("SELECT CASE WHEN OBJECT_ID(N'Cadastro.PrestadorComentario',N'U') IS NOT NULL THEN 1 ELSE 0 END Pronto");
 return Number(row?.Pronto)===1;
}
export async function clientesReady(cfg, db) {
 if(!cfg.pc01||!cfg.pc02)return false;
 const [row]=await db.query("SELECT CASE WHEN OBJECT_ID(N'Cadastro.Cliente',N'U') IS NOT NULL AND OBJECT_ID(N'Cadastro.ClienteDeposito',N'U') IS NOT NULL THEN 1 ELSE 0 END Pronto");
 return Number(row?.Pronto)===1;
}
export async function contractContextReady(cfg, db){
 if(!cfg.pc04)return false;
 const [row]=await db.query("SELECT CASE WHEN OBJECT_ID(N'Operacao.ContratacaoContexto',N'U') IS NOT NULL THEN 1 ELSE 0 END Pronto");
 return Number(row?.Pronto)===1;
}
export async function contractCustomersReady(db){
 const [row]=await db.query("SELECT CASE WHEN OBJECT_ID(N'Operacao.ContratacaoCliente',N'U') IS NOT NULL THEN 1 ELSE 0 END Pronto");
 return Number(row?.Pronto)===1;
}
export async function assertContractDepotChangeReady(cfg,db){
 if(!cfg.pc04)return;
 const row=(await db.query("SELECT CASE WHEN OBJECT_ID(N'Operacao.ContratacaoNumeroTransferido',N'U') IS NOT NULL AND OBJECT_ID(N'Operacao.CK_PC04_DepositoEvento',N'C') IS NOT NULL THEN 1 ELSE 0 END Pronto"))[0];
 if(Number(row?.Pronto)!==1)throw Error('Alteração de depósito pendente: aplique a migração 46 antes de iniciar o portal.');
}
export async function directorReleaseReady(db){
 const [row]=await db.query(`SELECT CASE WHEN OBJECT_ID(N'Operacao.ContratacaoLiberacaoAntecipada',N'U') IS NOT NULL
  AND OBJECT_ID(N'Seguranca.NotificacaoLiberacaoLeitura',N'U') IS NOT NULL
  AND OBJECT_ID(N'Seguranca.NotificacaoLiberacaoResultadoLeitura',N'U') IS NOT NULL
  AND EXISTS(SELECT 1 FROM Seguranca.PerfilAcesso WHERE Codigo='PC01_DIRETOR' AND Ativo=1) THEN 1 ELSE 0 END Pronto`);
 return Number(row?.Pronto)===1;
}
export async function assertDirectorReleaseReady(cfg,db){
 if(cfg.pc04&&!await directorReleaseReady(db))throw Error('Liberação antecipada pendente: aplique as migrações 52 e 53 antes de iniciar o portal.');
}
export async function overnightEntryReady(db){
 const [row]=await db.query(`SELECT 1 Pronto FROM sys.check_constraints
  WHERE parent_object_id=OBJECT_ID(N'Operacao.Contratacao') AND name=N'CK_PC04_Real_Overnight'
  AND is_disabled=0 AND is_not_trusted=0
  AND OBJECT_ID(N'Operacao.CK_PC04_Real',N'C') IS NULL`);
 return Number(row?.Pronto)===1;
}
export async function assertOvernightEntryReady(cfg,db){
 if(cfg.pc04&&!await overnightEntryReady(db))throw Error('Entrada após meia-noite pendente: aplique a migração 54 antes de iniciar o portal.');
}
export async function pointWindowReady(db){
 const [row]=await db.query(`SELECT COUNT(*) Pronto FROM sys.check_constraints
  WHERE parent_object_id=OBJECT_ID(N'Operacao.Contratacao') AND name IN(N'CK_PC04_Real_PointWindow',N'CK_PC04_Real_Overnight')
  AND is_disabled=0 AND is_not_trusted=0`);
 return Number(row?.Pronto)===2;
}
export async function assertPointWindowReady(cfg,db){
 if(cfg.pc05&&!await pointWindowReady(db))throw Error('Janela de ponto pendente: aplique a migração 60 antes de iniciar o portal.');
}
export async function pointJustificationReady(db){
 // The runtime user may see the check constraints without being able to read their definitions.
 const [row]=await db.query(`SELECT 1 Pronto FROM sys.check_constraints
  WHERE parent_object_id=OBJECT_ID(N'Operacao.ContratacaoEvento') AND name=N'CK_PC04_PontoJustificativaDados'
  AND is_disabled=0 AND is_not_trusted=0
  AND OBJECT_ID(N'Operacao.CK_PC04_PontoEvento',N'C') IS NULL
  AND OBJECT_ID(N'Operacao.CK_PC04_PlanejamentoEvento',N'C') IS NULL`);
 return Number(row?.Pronto)===1;
}
export async function assertPointJustificationReady(cfg,db){
 if(cfg.pc04&&!await pointJustificationReady(db))throw Error('Justificativa de ponto pendente: aplique a migração 55 antes de iniciar o portal.');
}
export async function manualEntryOnlyReady(db){
 const [row]=await db.query(`SELECT 1 Pronto FROM sys.columns
  WHERE object_id=OBJECT_ID(N'Operacao.ContratacaoHorarioSolicitacao') AND name=N'SaidaReal' AND is_nullable=1`);
 return Number(row?.Pronto)===1;
}
export async function assertManualEntryOnlyReady(cfg,db){
 if(cfg.pc04&&!await manualEntryOnlyReady(db))throw Error('Entrada manual sem saída pendente: aplique a migração 57 antes de iniciar o portal.');
}
export async function contractPreReleaseReady(db){
 const [row]=await db.query(`SELECT 1 Pronto FROM sys.check_constraints
  WHERE parent_object_id=OBJECT_ID(N'Operacao.Contratacao') AND name=N'CK_PC04_PreLiberada'
  AND is_disabled=0 AND is_not_trusted=0`);
 return Number(row?.Pronto)===1;
}
export async function assertContractPreReleaseReady(cfg,db){
 if(cfg.pc04&&!await contractPreReleaseReady(db))throw Error('Pré-liberação pendente: aplique a migração 58 antes de iniciar o portal.');
}
export async function contractOpenTimeReady(db){
 const [row]=await db.query(`SELECT 1 Pronto FROM sys.check_constraints
  WHERE parent_object_id=OBJECT_ID(N'Operacao.Contratacao') AND name=N'CK_PC04_LiberacaoSemPonto'
  AND is_disabled=0 AND is_not_trusted=0`);
 return Number(row?.Pronto)===1;
}
export async function assertContractExclusionReady(cfg,db){
 if(!cfg.pc04)return;
 const row=(await db.query("SELECT CASE WHEN OBJECT_ID(N'Operacao.ContratacaoExclusaoSolicitacao',N'U') IS NOT NULL AND OBJECT_ID(N'Operacao.ContratacaoNumeroExcluido',N'U') IS NOT NULL THEN 1 ELSE 0 END Pronto"))[0];
 if(Number(row?.Pronto)!==1)throw Error('Exclusão de contratações pendente: aplique a migração 45 antes de iniciar o portal.');
}
export async function assertFinanceReady(cfg,db){
 if(!cfg.fin01)return;
 const row=(await db.query("SELECT CASE WHEN OBJECT_ID(N'Financeiro.ContratacaoRecibo',N'U') IS NOT NULL THEN 1 ELSE 0 END Recibo,CASE WHEN OBJECT_ID(N'Financeiro.ContratacaoBaixa',N'U') IS NOT NULL THEN 1 ELSE 0 END Baixa,CONVERT(varchar(10),(SELECT value FROM sys.extended_properties WHERE class=0 AND name='JETTA_FIN04_RESET')) Reset"))[0];
 if(Number(row?.Recibo)!==1||Number(row?.Baixa)!==1||row?.Reset!=='1')throw Error('Financeiro pendente: aplique as migrações 33, 34 e 35, nessa ordem, antes de iniciar o piloto.');
}
export function pilotConfig(privateConfig){
 if(privateConfig.database!==pilotDatabase||privateConfig.host!=='127.0.0.1'||!['SIMULADO','REGISTRO_EXTERNO'].includes(privateConfig.finance)||!/^[-A-Za-z0-9_.\\]+$/.test(privateConfig.server||'')||!Number.isInteger(privateConfig.port)||privateConfig.port<1024||privateConfig.port>65535||!['pilotInstance','mfaKey','token'].every(k=>/^[a-f0-9]{64}$/.test(privateConfig[k]||'')))throw Error('Configuracao privada do piloto invalida');
 return {fin01:privateConfig.pc04===true,mfaRequired:false,server:privateConfig.server,database:pilotDatabase,host:'127.0.0.1',port:privateConfig.port,driver:'ODBC Driver 18 for SQL Server',trust:true,token:privateConfig.token,pilotInstance:privateConfig.pilotInstance,runtimeMode:'LOCAL_PILOT_V1',pc01:privateConfig.pc01===true,pc02:privateConfig.pc02===true,pc03:privateConfig.pc03===true,pc04:privateConfig.pc04===true,pc05:privateConfig.pc05===true,pc08:false,pc10:false,pc11:false,b32:true,b33:true,b34:true,b41:true,b42:true,b43:true,b51:false,b52:false,b52a:false,b52b:false,b52c:false,b53f01:false,b53f03:false,b61:false,finalLab:false,finalLabToolsRoot:privateConfig.toolsRoot};
}
