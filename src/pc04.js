import {createHash} from 'node:crypto';
import {withDb,intLiteral as n,nvarcharLiteral as s} from './auth-db.js';
import {localSupervisorSql,roleSql} from './access-policy.js';
import {assertMfa} from './b4.js';
import {PlanningError,money} from './b3.js';
import {contractMovements} from './pc10-ledger.js';

const fail=(message,status=400)=>{throw new PlanningError(message,status);};
const yes=v=>v===true||v===1||v===1n||v==='1';
const json=value=>JSON.stringify(value,(_key,v)=>typeof v==='bigint'?v.toString():v);
const keys=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail('CAMPOS_INVALIDOS');};
const serviceDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
const batchLimit=50;
const creationFields=['depositoId','tipoServicoId','gestorId','dataServico','inicioPrevisto','fimPrevisto','valor','motivo','observacao'];
function identifier(value){if(!['string','number','bigint'].includes(typeof value)||!/^[1-9]\d*$/.test(String(value)))fail('IDENTIFICADOR_INVALIDO');try{return n(value);}catch{fail('IDENTIFICADOR_INVALIDO');}}
function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'2000-01-01'||value>'9998-12-31')fail('DATA_INVALIDA');
 const parsed=new Date(value+'T00:00:00Z');if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)fail('DATA_INVALIDA');return value;
}
function timestamp(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))fail('HORARIO_INVALIDO');
 date(value.slice(0,10));return value;
}
function period(start,end,serviceDate){
 timestamp(start);timestamp(end);if(end<=start)fail('PERIODO_INVALIDO');
 if(serviceDate)periodDates(start,end,serviceDate);
}
function periodDates(start,end,serviceDate,allowNextDayStart=false){
 const next=new Date(serviceDate+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);
 const nextDay=next.toISOString().slice(0,10),startDay=start?.slice(0,10);
 if((startDay&&startDay!==serviceDate&&!(allowNextDayStart&&startDay===nextDay))||(end!==null&&end.slice(0,10)>nextDay))fail('PERIODO_INVALIDO');
}
function actualTimes(start,end){
 if(end===null)timestamp(start);
 else period(start,end);
}
function actualPeriod(start,end,contract){
 if(end===null&&contract.SaidaReal)fail('SAIDA_REAL_JA_REGISTRADA',409);
 // The unchanged punch may be outside the manual date range when its window crossed midnight.
 periodDates(start===contract.EntradaReal?null:start,end===contract.SaidaReal?null:end,contract.DataServico,start<=contract.FimPrevisto);
}
function manualHoursSet(start,end,previous,onlyMissing){
 const fields=[];
 // The form carries existing punches at minute precision when the other field is edited.
 const preserve=(time,origin,submitted)=>time&&(onlyMissing||origin==='TOKEN'&&time===submitted);
 if(!preserve(previous.EntradaReal,previous.EntradaOrigem,start))fields.push(`EntradaReal='${start}:00',EntradaOrigem='MANUAL'`);
 if(end!==null&&!preserve(previous.SaidaReal,previous.SaidaOrigem,end))fields.push(`SaidaReal='${end}:00',SaidaOrigem='MANUAL'`);
 return fields.join(',');
}
function reason(value,error='MOTIVO_OBRIGATORIO'){if(typeof value!=='string'||!value.trim()||value.trim().length>800)fail(error);return value.trim();}
function retroactiveReason(user,serviceDate,motivo,previousDate){
 if(serviceDate===previousDate||serviceDate>=serviceDay.format(new Date()))return null;
 if(!user.admin)fail('DATA_RETROATIVA_SOMENTE_ADMIN',403);
 return reason(motivo,'MOTIVO_RETROATIVO_OBRIGATORIO');
}
function version(value){if(!Number.isSafeInteger(value)||value<1)fail('VERSAO_INVALIDA');return value;}
function creationInput(body){
 const v={depositoId:identifier(body.depositoId),tipoServicoId:identifier(body.tipoServicoId),gestorId:identifier(body.gestorId),dataServico:timestamp(body.inicioPrevisto).slice(0,10),inicioPrevisto:body.inicioPrevisto,fimPrevisto:body.fimPrevisto,valor:money(body.valor)};
 if(body.dataServico!==undefined&&date(body.dataServico)!==v.dataServico)fail('PERIODO_INVALIDO');
 period(v.inicioPrevisto,v.fimPrevisto,v.dataServico);return v;
}
function creationObservation(cfg,body){
 if(body.observacao!=null&&typeof body.observacao!=='string')fail('OBSERVACAO_INVALIDA');
 const observacao=body.observacao?.trim()||null;
 if(observacao?.length>800)fail('OBSERVACAO_INVALIDA');
 if(observacao&&!cfg.contratacaoContexto)fail('CONTEXTO_CONTRATACAO_INDISPONIVEL',409);
 return observacao;
}
async function actorDb(db,actor,write){
 const uid=identifier(actor),row=(await db.query(`SELECT u.UsuarioId,CASE WHEN ${roleSql(uid,'ADMIN')} AND u.Perfil='ADMIN' THEN 1 ELSE 0 END Adm,CASE WHEN ${roleSql(uid,'COORDENADOR')} THEN 1 ELSE 0 END Coordenador,CASE WHEN ${roleSql(uid,'DIRETOR')} THEN 1 ELSE 0 END Diretor,CASE WHEN ${roleSql(uid,'GESTOR')} THEN 1 ELSE 0 END Gestor,CASE WHEN ${roleSql(uid,'FINANCEIRO')} THEN 1 ELSE 0 END Financeiro FROM Seguranca.Usuario u WITH(HOLDLOCK) WHERE u.UsuarioId=${uid} AND u.Ativo=1`))[0];
 const admin=yes(row?.Adm),director=yes(row?.Diretor),coordinatorRole=yes(row?.Coordenador);
 const coordinator=director||coordinatorRole;
 const manager=yes(row?.Gestor),operational=admin||coordinator||manager,finance=yes(row?.Financeiro);
 if(!operational&&(write||!finance))fail('PERMISSAO_NEGADA',403);
 const canReleaseEarly=admin||director;
 return {admin,director,coordinator,manager,operational,finance,canPreRelease:manager||coordinatorRole,canRelease:admin||coordinator,canReleaseEarly,podeSolicitarAntecipacao:!canReleaseEarly&&coordinatorRole};
}
export const scope=(actor,user,alias='c')=>user.admin?'1=1':`EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito uf WHERE uf.UsuarioId=${identifier(actor)} AND uf.DepositoId=${alias}.DepositoId AND uf.RevogadoEmUtc IS NULL)`;
// Financial permission grants the released view only inside assigned depots.
const visibility=(actor,user,alias='c')=>user.finance&&!user.admin?`(${scope(actor,user,alias)} AND (${user.operational?'1=1':alias+".Status='LIBERADA'"}))`:scope(actor,user,alias);
export const responsibleScope=branch=>`((${roleSql('u.UsuarioId','ADMIN')} AND u.Perfil='ADMIN') OR ((${roleSql('u.UsuarioId','GESTOR')} OR ${localSupervisorSql('u.UsuarioId')}) AND EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito rf WHERE rf.UsuarioId=u.UsuarioId AND rf.DepositoId=${branch} AND rf.RevogadoEmUtc IS NULL)))`;
const pendingHoursMatch="hs.ContratacaoId=c.ContratacaoId AND hs.Status='PENDENTE'";
const pointToleranceSeconds=30*60;
const pointTypes={ENTRADA:{label:'Entrada',planned:'InicioPrevisto',actual:'EntradaReal',origin:'EntradaOrigem'},SAIDA:{label:'Saida',planned:'FimPrevisto',actual:'SaidaReal',origin:'SaidaOrigem'}};
const pointOutsideTolerance=(alias,{planned,actual,origin})=>`(${alias}.${origin}='TOKEN' AND ABS(DATEDIFF_BIG(second,${alias}.${planned},${alias}.${actual}))>${pointToleranceSeconds})`;
// An explanation belongs to one punch and to the exact scheduled and recorded times it covered.
const pointJoins=Object.entries(pointTypes).map(([type,point])=>{
 const {label,planned,actual}=point;
 return ` OUTER APPLY(
 SELECT CONVERT(varchar(19),c.${planned},126) Previsto,CONVERT(varchar(19),c.${actual},126) Real,nota.JustificativaId,nota.Motivo
 FROM (SELECT 1 Registro WHERE ${pointOutsideTolerance('c',point)}) batida
 OUTER APPLY(
  SELECT TOP(1) CONVERT(varchar(20),a.AuditoriaId) JustificativaId,CONVERT(nvarchar(800),JSON_VALUE(a.DetalhesJson,'$.motivo')) Motivo
  FROM Seguranca.Auditoria a
  WHERE a.Entidade='Contratacao' AND a.EntidadeId=c.ContratacaoId AND a.Acao IN('PC04_PONTO_JUSTIFICAR','PC04_ANOTAR_PONTO')
   AND JSON_VALUE(a.DetalhesJson,'$.batida')='${type}'
   AND JSON_VALUE(a.DetalhesJson,'$.previsto')=CONVERT(varchar(19),c.${planned},126)
   AND JSON_VALUE(a.DetalhesJson,'$.real')=CONVERT(varchar(19),c.${actual},126)
  ORDER BY a.AuditoriaId DESC
 ) nota
 ) ponto${label}`;
}).join('');
const pointPending=`(${Object.values(pointTypes).map(({label})=>`(ponto${label}.Previsto IS NOT NULL AND ponto${label}.JustificativaId IS NULL)`).join(' OR ')})`;
const pointColumns=Object.values(pointTypes).map(({label})=>`,ponto${label}.Previsto Ponto${label}Previsto,ponto${label}.Real Ponto${label}Real,ponto${label}.JustificativaId Ponto${label}JustificativaId`).join('');
const readyForRelease='PRONTAS_PARA_LIBERAR';
const preReleased='PRE_LIBERADA';
const releaseAt='DATEADD(hour,5,c.CriadoEmUtc)';
const releaseTimeReached=`${releaseAt}<=SYSUTCDATETIME()`;
const readyForReleasePredicate=user=>`c.Status='ABERTA' AND ${user.pontoAposLiberacao?'(c.PreLiberada=1 OR (c.EntradaReal IS NOT NULL AND c.SaidaReal IS NOT NULL))':'c.EntradaReal IS NOT NULL AND c.SaidaReal IS NOT NULL'}
 AND c.PagoEmUtc IS NULL AND c.LiberacaoBloqueada=0
 AND NOT EXISTS(SELECT 1 FROM Operacao.ContratacaoHorarioSolicitacao hs WHERE ${pendingHoursMatch})`;
const readyForActor=user=>readyForReleasePredicate(user)+(user.canReleaseEarly?'':` AND ${releaseTimeReached}`);
export const canCompleteReleasedTime=row=>row.Status==='LIBERADA'&&Number(row.VersaoLiberacaoSemPonto)>0&&(!row.EntradaReal||!row.SaidaReal);
const releasedTimeScope='c.Status=\'LIBERADA\' AND c.VersaoLiberacaoSemPonto IS NOT NULL AND (c.EntradaReal IS NULL OR c.SaidaReal IS NULL)';
function preservePunchedTime(row,start,end){
 if((row.EntradaReal&&row.EntradaReal.slice(0,16)!==start)||(row.SaidaReal&&row.SaidaReal.slice(0,16)!==end))fail('PONTO_REGISTRADO_PRESERVADO',409);
}
const paidContract=`c.Status='LIBERADA' AND c.ValorLiberado IS NOT NULL AND c.LiberadoEmUtc IS NOT NULL AND EXISTS(
 SELECT 1 FROM Financeiro.ContratacaoBaixa b WHERE b.ContratacaoId=c.ContratacaoId AND b.DesfeitoEmUtc IS NULL)`;
const operationSituation=(financeEnabled,user)=>`CASE WHEN c.PreLiberada=1 THEN '${preReleased}' WHEN ${readyForActor(user)} THEN '${readyForRelease}'
 ${financeEnabled?`WHEN ${paidContract} THEN 'PAGO'`:''} ELSE c.Status END`;
const readyColumn=user=>`CAST(CASE WHEN ${readyForActor(user)} THEN 1 ELSE 0 END AS bit) ProntaParaLiberar`;
function situationPredicate(cfg,user,value){
 if(value===readyForRelease)return readyForActor(user);
 if(value===preReleased)return 'c.PreLiberada=1';
 if(value==='PAGO')return paidContract;
 const status=`c.Status='${value}'`;
 if(value==='ABERTA')return `${status} AND c.PreLiberada=0 AND NOT (${readyForActor(user)})`;
 if(value==='LIBERADA'&&cfg.fin01)return `${status} AND NOT (${paidContract})`;
 return status;
}
function situationScope(cfg,user,situations,fromPanel,visible,allowGlobalReady=false){
 if(!situations.length)return visible+(fromPanel?" AND c.Status<>'CANCELADA'":'');
 const globalReady=allowGlobalReady&&user.director&&situations.includes(readyForRelease);
 const scoped=globalReady?situations.filter(status=>status!==readyForRelease):situations;
 const alternatives=[];
 if(scoped.length){
  const predicates=scoped.map(status=>`(${situationPredicate(cfg,user,status)})`);
  alternatives.push(`(${visible} AND (${predicates.join(' OR ')}))`);
 }
 if(globalReady)alternatives.push(`(${readyForActor(user)})`);
 return `(${alternatives.join(' OR ')})`;
}
const columns=`c.ContratacaoId,c.Numero,c.DepositoId,c.PrestadorId,c.TipoServicoId,p.Nome Prestador,f.Nome Deposito,f.CentroCusto,t.Nome Tipo,
 CONVERT(varchar(10),c.DataServico,23) DataServico,CONVERT(varchar(16),c.InicioPrevisto,126) InicioPrevisto,CONVERT(varchar(16),c.FimPrevisto,126) FimPrevisto,
 CONVERT(varchar(16),c.EntradaReal,126) EntradaReal,CONVERT(varchar(16),c.SaidaReal,126) SaidaReal,c.EntradaOrigem,c.SaidaOrigem,
 CONVERT(varchar(40),c.Valor) Valor,c.Status,c.PreLiberada,c.Versao,c.GestorResponsavelId,g.Nome GestorResponsavel,c.CriadoPor,c.ConferidoPor,CONVERT(varchar(23),c.CriadoEmUtc,126) CriadoEmUtc,
 CONVERT(varchar(23),c.LiberadoEmUtc,126) LiberadoEmUtc,CONVERT(varchar(40),c.ValorLiberado) ValorLiberado,CONVERT(varchar(23),c.PagoEmUtc,126) PagoEmUtc,c.LiberacaoBloqueada,
 CONVERT(varchar(23),${releaseAt},126)+'Z' LiberacaoDisponivelEmUtc,CASE WHEN ${releaseTimeReached} THEN 1 ELSE 0 END PrazoMinimoCumprido,
 (SELECT TOP(1) hs.SolicitacaoId FROM Operacao.ContratacaoHorarioSolicitacao hs WHERE ${pendingHoursMatch}) HorarioPendenteId,
 CASE WHEN pontoEntrada.Previsto IS NOT NULL OR pontoSaida.Previsto IS NOT NULL THEN 1 ELSE 0 END PontoForaHorario,
 CASE WHEN c.Status='ABERTA' AND ${pointPending} THEN 1 ELSE 0 END PontoPendente`;
const joins=' JOIN Cadastro.Prestador p ON p.PrestadorId=c.PrestadorId JOIN Cadastro.Deposito f ON f.DepositoId=c.DepositoId JOIN Cadastro.TipoServico t ON t.TipoServicoId=c.TipoServicoId JOIN Seguranca.Usuario g ON g.UsuarioId=c.GestorResponsavelId';
export async function record(db,actor,user,id,write=false,financeEnabled,supervisionScope){
 const openTime=user.pontoAposLiberacao?',c.VersaoLiberacaoSemPonto':'';
 const situation=financeEnabled===undefined||write?'':`,${operationSituation(financeEnabled,user)} Situacao,${readyColumn(user)}`;
 const scoped=write?scope(actor,user):visibility(actor,user);
 const access=user.director&&supervisionScope?`(${scoped} OR (${supervisionScope}))`:scoped;
 const notes=supervisionScope&&!write&&user.operational?`,CASE WHEN ${scoped} THEN pontoEntrada.Motivo END PontoEntradaMotivo,CASE WHEN ${scoped} THEN pontoSaida.Motivo END PontoSaidaMotivo`:'';
 const row=(await db.query(`SELECT ${columns}${openTime}${pointColumns}${situation}${notes} FROM Operacao.Contratacao c${write?' WITH(UPDLOCK,HOLDLOCK)':''}${joins}${pointJoins} WHERE c.ContratacaoId=${identifier(id)} AND ${access}`))[0];
 if(!row)fail('CONTRATACAO_INDISPONIVEL',404);return row;
}
export async function transaction(cfg,actor,token,write,fn){return withDb(cfg,async db=>{
 await db.query('SET NOCOUNT ON;SET XACT_ABORT ON;SET LOCK_TIMEOUT 5000;SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;'+(write&&!cfg.pc10&&!cfg.fin01?"IF OBJECT_ID('Financeiro.PC10Movimento','U') IS NOT NULL THROW 55916,N'PC10 provisionado exige escrituracao ativa',1;":''));await db.beginTransaction();
 try{
  if(write){const lock=(await db.query("DECLARE @r int;EXEC @r=sys.sp_getapplock @Resource='JettaControl.PC04',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;SELECT @r R;"))[0];if(!lock||!Number.isInteger(Number(lock.R))||Number(lock.R)<0)fail('OPERACAO_OCUPADA',409);}
  const user=await actorDb(db,actor,write);user.pontoAposLiberacao=cfg.fin01===true&&cfg.pontoAposLiberacao===true;if(write)await assertMfa(db,actor,token,cfg);const result=await fn(db,user);await db.commit();return result;
 }catch(e){try{await db.rollback();}catch{}if(e.odbcErrors?.some(x=>[2601,2627].includes(Number(x.code))))fail('PRESTADOR_JA_CONTRATADO_NA_DATA',409);throw e;}
});}
function auditDetails(actor,details){
 // The database supplies the identity at the instant of the event. Never accept
 // a display name/profile from a posted form as historical attribution.
 return `JSON_MODIFY(${s(json(details),'max')},'$.ator',JSON_QUERY((SELECT u.Nome nome,u.Perfil cargo FROM Seguranca.Usuario u WITH(HOLDLOCK) WHERE u.UsuarioId=${identifier(actor)} FOR JSON PATH,WITHOUT_ARRAY_WRAPPER)))`;
}
export async function event(db,actor,id,action,details){
 const payload=auditDetails(actor,details);
 await db.query(`INSERT Operacao.ContratacaoEvento(ContratacaoId,Acao,AtorUsuarioId,Versao,Status,Valor,ValorLiberado,DetalhesJson) SELECT ContratacaoId,'${action}',${identifier(actor)},Versao,Status,Valor,ValorLiberado,${payload} FROM Operacao.Contratacao WHERE ContratacaoId=${identifier(id)}`);
 await db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson) VALUES(N'Contratacao',${identifier(id)},N'PC04_${action}',${identifier(actor)},${payload})`);
}
// Keep the nvarchar(max) payload last: ODBC fetches unbounded columns after bound columns.
async function contractHistory(db,id){return db.query(`WITH Historico AS(
 SELECT e.EventoId,e.EventoId Ordem,e.Acao,e.AtorUsuarioId,e.Versao,e.Status,e.Valor,e.ValorLiberado,e.CriadoEmUtc,e.DetalhesJson
 FROM Operacao.ContratacaoEvento e WHERE e.ContratacaoId=${identifier(id)}
 UNION ALL
 SELECT NULL,a.AuditoriaId,CASE WHEN a.Acao='PC04_OBSERVACAO' THEN 'OBSERVACAO' ELSE 'PONTO_JUSTIFICAR' END,a.AtorUsuarioId,TRY_CONVERT(int,JSON_VALUE(a.DetalhesJson,'$.versao')),
  JSON_VALUE(a.DetalhesJson,'$.status'),TRY_CONVERT(decimal(18,2),JSON_VALUE(a.DetalhesJson,'$.valor')),
  TRY_CONVERT(decimal(18,2),JSON_VALUE(a.DetalhesJson,'$.valorLiberado')),a.DataHoraUtc,a.DetalhesJson
 FROM Seguranca.Auditoria a WHERE a.Entidade='Contratacao' AND a.EntidadeId=${identifier(id)} AND a.Acao IN('PC04_ANOTAR_PONTO','PC04_OBSERVACAO')
 )
 SELECT e.EventoId,e.Acao,e.AtorUsuarioId,e.Versao,e.Status,
 CONVERT(varchar(40),e.Valor) Valor,CONVERT(varchar(40),e.ValorLiberado) ValorLiberado,
 CONVERT(varchar(23),e.CriadoEmUtc,126) CriadoEmUtc,JSON_VALUE(e.DetalhesJson,'$.motivo') Motivo,
 COALESCE(JSON_VALUE(e.DetalhesJson,'$.ator.nome'),u.Nome,N'Usuário não identificado') AtorNome,
 COALESCE(JSON_VALUE(e.DetalhesJson,'$.ator.cargo'),u.Perfil) AtorCargo,
 CASE WHEN JSON_VALUE(e.DetalhesJson,'$.ator.nome') IS NOT NULL AND JSON_VALUE(e.DetalhesJson,'$.ator.cargo') IS NOT NULL THEN 1 ELSE 0 END AtorIdentificacaoHistorica,e.DetalhesJson
 FROM Historico e LEFT JOIN Seguranca.Usuario u ON u.UsuarioId=e.AtorUsuarioId ORDER BY e.CriadoEmUtc,e.Ordem`);}
const observationQuery=(contract,visible='1=1')=>`SELECT TOP(1) CONVERT(varchar(20),a.AuditoriaId) ObservacaoId,
 CONVERT(nvarchar(800),JSON_VALUE(a.DetalhesJson,'$.motivo')) ObservacaoTexto
 FROM Seguranca.Auditoria a WHERE a.Entidade='Contratacao' AND a.EntidadeId=${contract} AND a.Acao='PC04_OBSERVACAO' AND ${visible}
 ORDER BY a.AuditoriaId DESC`;
const contractObservation=row=>row?.ObservacaoId?{id:row.ObservacaoId,texto:row.ObservacaoTexto??''}:null;
function pointDivergences(row){
 const divergences=[];
 for(const [batida,{label}] of Object.entries(pointTypes)){
  const previsto=row[`Ponto${label}Previsto`],real=row[`Ponto${label}Real`];
  if(!previsto)continue;
  divergences.push({batida,previsto,real,desvioSegundos:(Date.parse(real+'Z')-Date.parse(previsto+'Z'))/1000,
   justificada:!!row[`Ponto${label}JustificativaId`],motivo:row[`Ponto${label}Motivo`]??null});
 }
 return divergences;
}
export async function catalog(cfg,actor){return transaction(cfg,actor,null,false,async(db,user)=>{
 const depositosFiltro=await db.query(`SELECT f.DepositoId,f.Nome FROM Cadastro.Deposito f WHERE ${scope(actor,user,'f')} ORDER BY f.Nome,f.DepositoId`);
 if(!user.operational)return {depositosFiltro,pc04:true,podeOperar:false,podeLiberar:false,podeAprovarHorarios:false,depositos:[],tipos:[],prestadores:[],gestores:[]};
 const registros={depositosFiltro,pc04:true,podeOperar:true,podeLancarRetroativo:user.admin,podeAprovarHorarios:user.admin||user.coordinator,depositos:await db.query(`SELECT f.DepositoId,f.Nome,f.CentroCusto FROM Cadastro.Deposito f WHERE f.Ativo=1 AND ${scope(actor,user,'f')} ORDER BY f.Nome`),tipos:await db.query('SELECT TipoServicoId,Nome FROM Cadastro.TipoServico WHERE Ativo=1 ORDER BY Nome'),prestadores:await db.query(`SELECT p.PrestadorId,p.Nome,p.CPF,pf.DepositoId FROM Cadastro.Prestador p JOIN Cadastro.PrestadorDeposito pf ON pf.PrestadorId=p.PrestadorId AND pf.RevogadoEmUtc IS NULL JOIN Cadastro.Deposito f ON f.DepositoId=pf.DepositoId AND f.Ativo=1 WHERE p.Ativo=1 AND ${scope(actor,user,'f')} ORDER BY p.Nome,pf.DepositoId`),gestores:await db.query(`SELECT u.UsuarioId,u.Nome,f.DepositoId FROM Seguranca.Usuario u CROSS JOIN Cadastro.Deposito f WHERE u.Ativo=1 AND f.Ativo=1 AND ${scope(actor,user,'f')} AND ${responsibleScope('f.DepositoId')} ORDER BY u.Nome,u.UsuarioId,f.DepositoId`)};
 if(cfg.contratacaoContexto)registros.contratacaoContexto=true;
 if(user.director)registros.supervisaoGlobal=true;
 return {...registros,limitePrestadoresPorBloco:batchLimit,podeLiberar:user.canRelease,podeLiberarAntesDoPrazo:user.canReleaseEarly,pontoAposLiberacao:user.pontoAposLiberacao};
});}
function depositIds(value){
 if(typeof value!=='string'||value.length>10000||!value.trim())fail('FILTRO_INVALIDO');
 return [...new Set(value.trim().split(',').map(v=>identifier(v)))];
}
function listFilters(cfg,filters){
 keys(filters,['antes','numero','prestador','deposito','depositoId','depositoIds','centroCusto','gestor','dataServico','inicio','fim','valor','situacao','periodoContagem','painel']);
 if(filters.depositoIds!==undefined&&filters.depositoId!==undefined)fail('FILTRO_INVALIDO');
 const predicates=[];
 let situations=[];
 for(const [key,raw] of Object.entries(filters)){
  if(typeof raw!=='string')fail('FILTRO_INVALIDO');
  if(key==='painel'){if(raw!=='1')fail('FILTRO_INVALIDO');continue;}
  const value=raw.trim();if(!value||key==='antes')continue;
  if(key==='periodoContagem'){
   if(!['historico','15','30','90','6m'].includes(value))fail('FILTRO_INVALIDO');
  }
  else if(key==='numero')predicates.push('c.Numero='+identifier(value));
  else if(key==='depositoId')predicates.push('c.DepositoId='+identifier(value));
  else if(key==='depositoIds')predicates.push('c.DepositoId IN('+depositIds(value).join(',')+')');
  else if(key==='inicio')predicates.push("c.DataServico>='"+date(value)+"'");
  else if(key==='fim')predicates.push("c.DataServico<='"+date(value)+"'");
  else if(key==='dataServico')predicates.push("c.DataServico='"+date(value)+"'");
  else if(key==='valor')predicates.push('c.Valor='+money(value.replace(',','.')));
  else if(key==='situacao'){
   const allowed=['ABERTA',readyForRelease,preReleased,'LIBERADA','CANCELADA'];
   if(cfg.fin01)allowed.push('PAGO');
   situations=[...new Set(value.split(',').map(status=>status.trim()))];
   if(situations.some(status=>!allowed.includes(status)))fail('FILTRO_INVALIDO');
  }
  else{if(value.length>150||value.includes('\0'))fail('FILTRO_INVALIDO');const column={prestador:'p.Nome',deposito:'f.Nome',centroCusto:'f.CentroCusto',gestor:'g.Nome'}[key];predicates.push('CHARINDEX('+s(value,150)+','+column+' COLLATE Latin1_General_100_CI_AI)>0');}
 }
 if(filters.inicio?.trim()&&filters.fim?.trim()&&filters.inicio.trim()>filters.fim.trim())fail('PERIODO_FILTRO_INVALIDO');
 return {filtered:predicates.length?' AND '+predicates.join(' AND '):'',situations};
}
function providerCountPeriod(period){
 if(period==='historico')return '';
 const end=`CONVERT(date,'${serviceDay.format(new Date())}',23)`;
 const start=period==='6m'?`DATEADD(month,-6,${end})`:`DATEADD(day,${1-Number(period)},${end})`;
 return ` AND h.DataServico BETWEEN ${start} AND ${end}`;
}
const listPointColumns=Object.values(pointTypes).map(({label})=>`,ponto${label}.JustificativaId Ponto${label}JustificativaId,ponto${label}.Motivo Motivo${label},
 CASE WHEN ponto${label}.Previsto IS NOT NULL AND ponto${label}.JustificativaId IS NULL THEN 1 ELSE 0 END Ponto${label}Pendente`).join('');
const savedPunchColumns=Object.values(pointTypes).map(({label})=>`,CONVERT(varchar(16),batida${label}.Horario,126) ${label}Apontada`).join('');
const savedPunchJoins=Object.entries(pointTypes).map(([type,{label,origin}])=>`
 OUTER APPLY(SELECT TOP(1) ponto.Horario FROM Operacao.ContratacaoEvento e
  CROSS APPLY(VALUES(TRY_CONVERT(datetime2(0),JSON_VALUE(e.DetalhesJson,'$.horarioLocal'),126))) ponto(Horario)
  WHERE pagina.NoEscopoOperacional=1 AND pagina.${origin}='MANUAL' AND e.ContratacaoId=pagina.ContratacaoId
   AND e.Acao='TOKEN_USAR' AND JSON_VALUE(e.DetalhesJson,'$.tipo')='${type}' AND ponto.Horario IS NOT NULL
  ORDER BY e.Versao DESC) batida${label}`).join('');
function latestListNote(alias,actions,visible){
 return `OUTER APPLY(SELECT TOP(1) e.Acao,CONVERT(nvarchar(800),JSON_VALUE(e.DetalhesJson,'$.motivo')) Motivo
  FROM Operacao.ContratacaoEvento e WHERE e.ContratacaoId=pagina.ContratacaoId AND ${visible}
   AND e.Acao IN (${actions}) AND NULLIF(LTRIM(RTRIM(JSON_VALUE(e.DetalhesJson,'$.motivo'))),'') IS NOT NULL
  ORDER BY e.EventoId DESC) ${alias}`;
}
const manualHoursActions="'HORARIOS','HORARIO_APROV'";
function contractListRow({ValorTotal,TotalCanceladas,MotivoContratacao,ObservacaoId,ObservacaoTexto,PontoEntradaJustificativaId,PontoSaidaJustificativaId,PontoEntradaPendente,PontoSaidaPendente,
 MotivoEntrada,MotivoSaida,MotivoHorarioPendente,AcaoHorario,MotivoHorario,AcaoManual,MotivoManual,AcaoOperacional,MotivoOperacional,...row},operational){
 const observacoes=[];
 if(operational&&yes(row.NoEscopoOperacional)){
  if(yes(PontoEntradaPendente))observacoes.push({tipo:'ENTRADA_PENDENTE'});
  if(yes(PontoSaidaPendente))observacoes.push({tipo:'SAIDA_PENDENTE'});
  if(row.HorarioPendenteId)observacoes.push({tipo:'HORARIO_SOL',motivo:MotivoHorarioPendente});
  if(MotivoEntrada)observacoes.push({tipo:'ENTRADA_JUSTIFICADA',motivo:MotivoEntrada,justificativaId:PontoEntradaJustificativaId});
  if(MotivoSaida)observacoes.push({tipo:'SAIDA_JUSTIFICADA',motivo:MotivoSaida,justificativaId:PontoSaidaJustificativaId});
  const horarioManual=AcaoHorario==='HORARIOS'||AcaoHorario==='HORARIO_APROV';
  if(MotivoHorario&&(!row.HorarioPendenteId||horarioManual))observacoes.push({tipo:AcaoHorario,motivo:MotivoHorario});
  if(MotivoManual)observacoes.push({tipo:AcaoManual,motivo:MotivoManual});
  if(MotivoOperacional)observacoes.push({tipo:AcaoOperacional,motivo:MotivoOperacional});
 }
 const justificativa=operational&&yes(row.NoEscopoOperacional)?contractObservation({ObservacaoId,ObservacaoTexto}):null;
 return {...row,MotivoContratacao:operational&&yes(row.NoEscopoOperacional)?MotivoContratacao??null:null,Observacoes:observacoes,...(justificativa?{Justificativa:justificativa}:{})};
}
export async function list(cfg,actor,antes,filters={}){
 const {filtered,situations}=listFilters(cfg,filters),countPeriod=filters.periodoContagem?.trim();
 const fromPanel=filters.painel==='1';
 const before=antes===undefined?'':` AND c.ContratacaoId<${identifier(antes)}`;
 return transaction(cfg,actor,null,false,async(db,user)=>{
  const depotAccess=scope(actor,user),visible=visibility(actor,user);
  const matching=`FROM Operacao.Contratacao c${joins}${pointJoins} WHERE ${situationScope(cfg,user,situations,fromPanel,visible,true)}${filtered}`;
  const cancelledCount=fromPanel&&user.operational?`,(SELECT COUNT(*) FROM Operacao.Contratacao c${joins} WHERE ${visible}${filtered} AND c.Status='CANCELADA') TotalCanceladas`:'';
  const notesVisible='pagina.NoEscopoOperacional=1';
  const countColumn=countPeriod?`,CASE WHEN ${notesVisible} THEN historico.Total END TotalContratacoesPrestador,
   CASE WHEN ${notesVisible} THEN historico.ProblemasPonto END TotalContratacoesComProblemaPonto`:'';
  // Only aggregate the history for providers on the current page, within the reader's normal scope.
  const countJoin=countPeriod?`OUTER APPLY(SELECT COUNT(*) Total,
   COUNT(CASE WHEN ${Object.values(pointTypes).map(point=>pointOutsideTolerance('h',point)).join(' OR ')} THEN 1 END) ProblemasPonto
   FROM Operacao.Contratacao h
   WHERE h.PrestadorId=pagina.PrestadorId AND ${notesVisible} AND h.Status<>'CANCELADA'
   AND ${visibility(actor,user,'h')}${providerCountPeriod(countPeriod)}) historico`:'';
  const showProviderComment=user.operational&&cfg.prestadorComentarios===true;
  const commentColumns=showProviderComment?',pc.Tipo PrestadorComentarioTipo,pc.Texto PrestadorComentarioTexto':'';
  const commentJoin=showProviderComment?`LEFT JOIN Cadastro.PrestadorComentario pc ON pc.PrestadorId=pagina.PrestadorId AND ${notesVisible}`:'';
  const contextJoin=user.operational&&cfg.contratacaoContexto?`LEFT JOIN Operacao.ContratacaoContexto contexto ON contexto.ContratacaoId=pagina.ContratacaoId AND ${notesVisible}`:'';
  const notesColumns=user.operational?`,${contextJoin?'contexto.Observacao':'NULL'} MotivoContratacao,
   observacao.ObservacaoId,observacao.ObservacaoTexto,
   pendente.Motivo MotivoHorarioPendente,horario.Acao AcaoHorario,horario.Motivo MotivoHorario,
   manual.Acao AcaoManual,manual.Motivo MotivoManual,
   operacional.Acao AcaoOperacional,operacional.Motivo MotivoOperacional`:'';
  const notesJoins=user.operational?`${contextJoin}
   OUTER APPLY(${observationQuery('pagina.ContratacaoId',notesVisible)}) observacao
   LEFT JOIN Operacao.ContratacaoHorarioSolicitacao pendente ON pendente.SolicitacaoId=pagina.HorarioPendenteId AND ${notesVisible}
   ${latestListNote('horario',`${manualHoursActions},'HORARIO_NEGADO','PREVISTOS'`,notesVisible)}
   ${latestListNote('manual',manualHoursActions,`${notesVisible} AND horario.Acao NOT IN (${manualHoursActions})`)}
   ${latestListNote('operacional',"'CANCELAR','REVISAR','DEPOSITO'",notesVisible)}`:'';
  const openTime=user.pontoAposLiberacao?',c.VersaoLiberacaoSemPonto':'';
  // The audit history stays intact when a manual adjustment replaces an effective punch.
  const savedPunches=user.operational?savedPunchColumns:'';
  const punchHistory=user.operational?savedPunchJoins:'';
  const rows=await db.query(`WITH ConsultaTotal AS (
   SELECT CONVERT(varchar(40),COALESCE(SUM(c.Valor),0)) ValorTotal${cancelledCount} ${matching}
  ), Pagina AS (
   SELECT TOP(201) ${columns}${openTime},${operationSituation(cfg.fin01,user)} Situacao,${readyColumn(user)},CASE WHEN ${depotAccess} THEN 1 ELSE 0 END NoEscopoOperacional${user.operational?listPointColumns:''}
    ${matching}${before} ORDER BY c.ContratacaoId DESC
  ) SELECT pagina.*,total.ValorTotal${cancelledCount?',total.TotalCanceladas':''}${notesColumns}${commentColumns}${countColumn}${savedPunches} FROM ConsultaTotal total LEFT JOIN Pagina pagina ON 1=1
   ${notesJoins} ${commentJoin} ${countJoin} ${punchHistory} ORDER BY pagina.ContratacaoId DESC`);
  const valorTotal=rows[0]?.ValorTotal??'0.00';
  const registros=rows[0]?.ContratacaoId==null?[]:rows.slice(0,200).map(row=>contractListRow(row,user.operational));
  return {pc04:true,podeOperar:user.operational,podeLiberar:user.canRelease,registros,valorTotal,
   ...(fromPanel?{totalCanceladas:rows[0]?.TotalCanceladas??0}:{}),proximaPagina:rows.length>200?String(registros.at(-1).ContratacaoId):null};
 });
}
// Export uses the very same filter/visibility predicates, with one consistent read across all pages.
export async function exportData(cfg,actor,filters={},maxRows=100000){
 keys(filters,['numero','prestador','deposito','depositoId','depositoIds','centroCusto','gestor','dataServico','inicio','fim','valor','situacao','painel']);
 const {filtered,situations}=listFilters(cfg,filters);if(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000)fail('LIMITE_INVALIDO');
 const fromPanel=filters.painel==='1';
 return transaction(cfg,actor,null,false,async(db,user)=>{
  const registros=await db.query(`SELECT TOP(${maxRows+1}) c.PrestadorId,p.Nome Prestador,
   CONVERT(varchar(10),c.DataServico,23) DataServico,CONVERT(varchar(40),c.Valor) Valor,c.Status
   FROM Operacao.Contratacao c${joins} WHERE ${situationScope(cfg,user,situations,fromPanel,visibility(actor,user))}${filtered} ORDER BY c.ContratacaoId DESC`);
  if(registros.length>maxRows)fail('EXPORTACAO_MUITOS_REGISTROS',413);
  let depotName;if(filters.depositoId?.trim())depotName=(await db.query(`SELECT f.Nome FROM Cadastro.Deposito f WHERE f.DepositoId=${identifier(filters.depositoId.trim())} AND ${scope(actor,user,'f')}`))[0]?.Nome;
  if(filters.depositoIds?.trim())depotName=(await db.query(`SELECT f.DepositoId,f.Nome FROM Cadastro.Deposito f WHERE f.DepositoId IN(${depositIds(filters.depositoIds).join(',')}) AND ${scope(actor,user,'f')} ORDER BY f.Nome,f.DepositoId`)).map(r=>r.Nome).join(', ')||'Nenhum depósito autorizado';
  const used=Object.fromEntries(Object.entries(filters).map(([key,value])=>[key,value.trim()]).filter(([,value])=>value));
  const labels={numero:'Número',prestador:'Prestador',deposito:'Depósito',depositoId:'Depósito',depositoIds:'Depósitos',centroCusto:'Centro de custo',gestor:'Gestor responsável',dataServico:'Data do serviço',inicio:'Serviço desde',fim:'Serviço até',valor:'Valor (R$)',situacao:'Situação'};
  const filtrosTexto=Object.entries(used).filter(([key])=>key!=='painel'||!used.situacao).map(([key,value])=>{
   if(key==='painel')return 'Situação: Todas, exceto canceladas';
   let text=value;
   if(['depositoId','depositoIds'].includes(key))text=depotName||'ID '+value;
   else if(['dataServico','inicio','fim'].includes(key))text=value.split('-').reverse().join('/');
   else if(key==='situacao'){
    const names={[readyForRelease]:'Prontas para liberar',[preReleased]:'Pré-liberada',PAGO:'Pago'};
    text=situations.map(status=>names[status]||status).join(', ');
   }
   return labels[key]+': '+text;
  }).join('; ')||'Todos os registros autorizados, sem filtros adicionais';
  const byProvider=new Map();
  let cents=0n;
  for(const row of registros){
   const key=String(row.PrestadorId);
   let group=byProvider.get(key);
   if(!group){
    group={nome:row.Prestador,registros:[],canceladas:[],cents:0n};
    byProvider.set(key,group);
   }
   if(row.Status==='CANCELADA'){
    group.canceladas.push(row);
    continue;
   }
   group.registros.push(row);
   const value=BigInt(String(row.Valor).replace('.',''));
   group.cents+=value;
   cents+=value;
  }
  const decimal=value=>{
   const digits=String(value<0n?-value:value).padStart(3,'0');
   return (value<0n?'-':'')+digits.slice(0,-2)+'.'+digits.slice(-2);
  };
  const providerOrder=new Intl.Collator('pt-BR');
  const providers=[...byProvider.values()].sort((a,b)=>providerOrder.compare(a.nome,b.nome));
  const byDate=(a,b)=>a.DataServico.localeCompare(b.DataServico);
  const grupos=providers.filter(group=>group.registros.length).map(group=>({
   nome:group.nome,
   registros:group.registros.sort(byDate),
   subtotal:decimal(group.cents),
  }));
  const gruposCancelados=providers.filter(group=>group.canceladas.length).map(group=>({nome:group.nome,registros:group.canceladas.sort(byDate)}));
  const instant=cfg.exportNow?cfg.exportNow():new Date(),geradoEmUtc=instant.toISOString();
  const geradoEm=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(instant)+' (Brasília)';
  return {grupos,gruposCancelados,filtros:used,filtrosTexto,geradoEmUtc,geradoEm,quantidade:registros.length,total:decimal(cents)};
 });
}
export async function detail(cfg,actor,id){identifier(id);return transaction(cfg,actor,null,false,async(db,user)=>{
 const uid=identifier(actor);
 const row=await record(db,actor,user,id,false,Boolean(cfg.fin01),`c.ConferidoPor=${uid} OR (${readyForReleasePredicate(user)}) OR EXISTS(
  SELECT 1 FROM Operacao.ContratacaoHorarioSolicitacao hs WHERE hs.ContratacaoId=c.ContratacaoId AND (hs.Status='PENDENTE' OR hs.DecididoPor=${uid})) OR EXISTS(
  SELECT 1 FROM Operacao.ContratacaoLiberacaoAntecipada la WHERE la.ContratacaoId=c.ContratacaoId AND la.Status IN('APROVADA','NEGADA'))`);
 const podeOperar=user.operational&&(user.admin||await branchAllowed(db,actor,row.DepositoId));
 const podePreLiberar=Boolean(cfg.fin01&&user.canPreRelease&&canEstimate(row)&&podeOperar&&(!user.admin||await branchAllowed(db,actor,row.DepositoId)));
 const podeDecidirAntecipacao=user.canReleaseEarly;
 const [liberacaoAntecipada]=podeDecidirAntecipacao||user.podeSolicitarAntecipacao?await db.query(`SELECT TOP(1) SolicitacaoId,Status,Motivo FROM Operacao.ContratacaoLiberacaoAntecipada
  WHERE ContratacaoId=${identifier(id)} AND (VersaoContratacao=${Number(row.Versao)} OR Status='APROVADA')
  ${podeDecidirAntecipacao?'':`AND SolicitanteId=${uid}`} ORDER BY SolicitacaoId DESC`):[];
 if(cfg.contratacaoContexto&&podeOperar){
  const [context]=await db.query(`SELECT Observacao FROM Operacao.ContratacaoContexto WHERE ContratacaoId=${identifier(id)}`);
  if(context)Object.assign(row,context);
 }
 const result={registro:row,pc10:cfg.pc10===true&&!cfg.fin01,podeRegistrarHorariosDireto:podeOperar&&(user.admin||user.coordinator),podeOperar,podeLiberar:user.canRelease&&(podeOperar||user.director),podeLiberarAntesDoPrazo:user.canReleaseEarly,podeDecidirAntecipacao,podeSolicitarAntecipacao:user.podeSolicitarAntecipacao,liberacaoAntecipada:liberacaoAntecipada||null,podeAprovarHorarios:user.admin||user.coordinator,solicitacoesHorarios:user.operational?await db.query(`SELECT hs.SolicitacaoId,CONVERT(varchar(16),hs.EntradaReal,126) EntradaReal,CONVERT(varchar(16),hs.SaidaReal,126) SaidaReal,hs.Motivo,hs.SolicitanteId,u.Nome Solicitante,hs.Status,hs.DecididoPor,CONVERT(varchar(23),hs.DecididoEmUtc,126) DecididoEmUtc FROM Operacao.ContratacaoHorarioSolicitacao hs JOIN Seguranca.Usuario u ON u.UsuarioId=hs.SolicitanteId WHERE hs.ContratacaoId=${identifier(id)} ORDER BY hs.SolicitacaoId DESC`):[],...(cfg.pc05?{pc05:true,codigoRegistro:podeOperar?(await db.query(`SELECT LEFT(REPLACE(REPLACE(REPLACE(p.CPF,'.',''),'-',''),' ',''),4) CodigoRegistro FROM Cadastro.Prestador p WHERE p.PrestadorId=${identifier(row.PrestadorId)} AND LEN(REPLACE(REPLACE(REPLACE(p.CPF,'.',''),'-',''),' ',''))=11`))[0]?.CodigoRegistro||null:null}:{}),eventos:!user.director||podeOperar?await contractHistory(db,id):[]};
 const {PontoEntradaMotivo,PontoSaidaMotivo,...registro}=row;
 const justificativa=podeOperar&&yes(row.PontoForaHorario)?contractObservation((await db.query(observationQuery(identifier(id))))[0]):null;
 return {...result,registro,podePreLiberar,pontoAposLiberacao:user.pontoAposLiberacao,justificativa,divergenciasPonto:user.operational?pointDivergences(row):[]};
});}
async function branchAllowed(db,actor,branch){return (await db.query(`SELECT 1 V FROM Seguranca.UsuarioDeposito WHERE UsuarioId=${identifier(actor)} AND DepositoId=${identifier(branch)} AND RevogadoEmUtc IS NULL`)).length>0;}
const canEstimate=row=>row.Status==='ABERTA'&&!yes(row.LiberacaoBloqueada)&&row.ValorLiberado==null&&!row.LiberadoEmUtc&&!row.PagoEmUtc;
// A previsão é um atributo da contratação aberta. A conferência continua sendo a única liberação financeira.
export async function setPreRelease(cfg,actor,token,id,body,enabled){
 const contract=identifier(id);keys(body,['versao']);const expected=version(body.versao);
 return transaction(cfg,actor,token,true,async(db,user)=>{
  if(!cfg.fin01||!user.canPreRelease)fail('PRE_LIBERACAO_SEM_PERMISSAO',403);
  const row=await record(db,actor,user,id,true);
  if(user.admin&&!await branchAllowed(db,actor,row.DepositoId))fail('CONTRATACAO_INDISPONIVEL',404);
  if(Number(row.Versao)!==expected)fail('REGISTRO_ALTERADO_ATUALIZE',409);
  if(!canEstimate(row))fail('CONTRATACAO_FECHADA',409);
  if(yes(row.PreLiberada)===enabled)fail('PRE_LIBERACAO_SEM_ALTERACAO',409);
  await db.query(`UPDATE Operacao.Contratacao SET PreLiberada=${enabled?1:0},Versao=Versao+1 WHERE ContratacaoId=${contract} AND Versao=${expected}`);
  await event(db,actor,id,enabled?'PRE_LIBERAR':'PRE_RETIRAR',{preLiberada:enabled});
  return record(db,actor,user,id,true);
 });
}
async function assertCreationAccess(db,actor,user,v){
 if(!user.operational)fail('PERMISSAO_NEGADA',403);
 if(!user.admin&&!user.coordinator&&v.gestorId!==identifier(actor))fail('GESTOR_RESPONSAVEL_FIXO',403);
 if(!(await db.query(`SELECT f.DepositoId FROM Cadastro.Deposito f WITH(HOLDLOCK) WHERE f.DepositoId=${v.depositoId} AND f.Ativo=1 AND ${scope(actor,user,'f')}`)).length)fail('DEPOSITO_NAO_AUTORIZADA',403);
 if(!(await db.query(`SELECT u.UsuarioId FROM Seguranca.Usuario u WITH(HOLDLOCK) WHERE u.UsuarioId=${v.gestorId} AND u.Ativo=1 AND ${responsibleScope(v.depositoId)}`)).length)fail('GESTOR_RESPONSAVEL_INDISPONIVEL',403);
}
async function assertActiveType(db,v){
 if(!(await db.query(`SELECT TipoServicoId FROM Cadastro.TipoServico WITH(HOLDLOCK) WHERE TipoServicoId=${v.tipoServicoId} AND Ativo=1`)).length)fail('TIPO_INATIVO',409);
}
async function insertContract(db,actor,v,observacao,motivo,blocoId){
 // transaction() holds the PC04 application lock through commit; canceled rows retain their number.
 const inserted=(await db.query(`INSERT Operacao.Contratacao(Numero,DepositoId,PrestadorId,TipoServicoId,GestorResponsavelId,DataServico,InicioPrevisto,FimPrevisto,Valor,CriadoPor) OUTPUT inserted.ContratacaoId,inserted.Numero SELECT COALESCE(MAX(Numero),0)+1,${v.depositoId},${v.prestadorId},${v.tipoServicoId},${v.gestorId},'${v.dataServico}','${v.inicioPrevisto}:00','${v.fimPrevisto}:00',${v.valor},${identifier(actor)} FROM (SELECT Numero FROM Operacao.Contratacao WITH(UPDLOCK,HOLDLOCK) WHERE DepositoId=${v.depositoId} UNION ALL SELECT Numero FROM Operacao.ContratacaoNumeroExcluido WHERE DepositoId=${v.depositoId} UNION ALL SELECT Numero FROM Operacao.ContratacaoNumeroTransferido WHERE DepositoId=${v.depositoId}) numeros`))[0];
 if(!inserted)throw Error('Contratação não persistida');
 if(observacao)await db.query(`INSERT Operacao.ContratacaoContexto(ContratacaoId,Observacao)
  VALUES(${identifier(inserted.ContratacaoId)},${s(observacao,800)})`);
 await event(db,actor,inserted.ContratacaoId,'CRIAR',{dados:v,...(motivo?{motivo}:{}),...(blocoId?{blocoId}:{})});
 return inserted;
}
export async function create(cfg,actor,token,body){
 // Accept the former client fields from tabs that were opened before the form changed.
 keys(body,[...creationFields,'prestadorId','clienteId','clienteIds']);
 const v={...creationInput(body),prestadorId:identifier(body.prestadorId)},observacao=creationObservation(cfg,body);
 return transaction(cfg,actor,token,true,async(db,user)=>{
 const motivo=retroactiveReason(user,v.dataServico,body.motivo);
 await assertCreationAccess(db,actor,user,v);
 if(!(await db.query(`SELECT p.PrestadorId FROM Cadastro.Prestador p WITH(HOLDLOCK) JOIN Cadastro.PrestadorDeposito pf ON pf.PrestadorId=p.PrestadorId AND pf.DepositoId=${v.depositoId} AND pf.RevogadoEmUtc IS NULL WHERE p.PrestadorId=${v.prestadorId} AND p.Ativo=1`)).length)fail('PRESTADOR_SEM_VINCULO_ATIVO',409);
 await assertActiveType(db,v);
 const inserted=await insertContract(db,actor,v,observacao,motivo);
 const row=await record(db,actor,user,inserted.ContratacaoId,true);
 return observacao?{...row,Observacao:observacao}:row;
});}

function batchInput(cfg,body,confirm=false){
 keys(body,[...creationFields,'prestadorIds',...(confirm?['blocoId','confirmacao']:[])]);
 if(!Array.isArray(body.prestadorIds)||!body.prestadorIds.length||body.prestadorIds.length>batchLimit)fail('QUANTIDADE_PRESTADORES_INVALIDA');
 const prestadorIds=body.prestadorIds.map(identifier).sort();
 if(new Set(prestadorIds).size!==prestadorIds.length)fail('PRESTADORES_REPETIDOS');
 return {v:creationInput(body),prestadorIds,observacao:creationObservation(cfg,body)};
}
async function inspectBatch(db,actor,user,{v,prestadorIds}){
 const ids=prestadorIds.join(',');
 const providers=await db.query(`SELECT p.PrestadorId,p.Nome FROM Cadastro.Prestador p WITH(HOLDLOCK)
  WHERE p.PrestadorId IN(${ids}) AND p.Ativo=1 AND EXISTS(SELECT 1 FROM Cadastro.PrestadorDeposito pf WITH(HOLDLOCK)
    WHERE pf.PrestadorId=p.PrestadorId AND pf.DepositoId=${v.depositoId} AND pf.RevogadoEmUtc IS NULL)
  ORDER BY p.Nome,p.PrestadorId`);
 const valid=new Set(providers.map(row=>String(row.PrestadorId)));
 const unavailable=prestadorIds.filter(id=>!valid.has(id));
 if(unavailable.length)throw Object.assign(new PlanningError('PRESTADORES_INDISPONIVEIS',409),{prestadorIds:unavailable});
 const overlaps=await db.query(`SELECT c.PrestadorId,c.ContratacaoId,
   CONVERT(varchar(16),c.InicioPrevisto,126) InicioPrevisto,CONVERT(varchar(16),c.FimPrevisto,126) FimPrevisto
  FROM Operacao.Contratacao c WHERE c.PrestadorId IN(${ids}) AND c.Status<>'CANCELADA' AND ${scope(actor,user)}
   AND c.DataServico>=DATEADD(day,-1,CONVERT(date,'${v.dataServico}')) AND c.DataServico<='${v.fimPrevisto.slice(0,10)}'
   AND c.InicioPrevisto<'${v.fimPrevisto}:00' AND c.FimPrevisto>'${v.inicioPrevisto}:00'
  ORDER BY c.ContratacaoId`);
 const overlapping=new Set(overlaps.map(row=>String(row.PrestadorId)));
 const cents=BigInt(v.valor.replace('.',''))*BigInt(providers.length);
 return {
  prestadores:providers.map(row=>({id:String(row.PrestadorId),nome:row.Nome,sobreposicao:overlapping.has(String(row.PrestadorId))})),
  valor:v.valor,total:String(cents/100n)+'.'+String(cents%100n).padStart(2,'0'),
  confirmacao:createHash('sha256').update(json({v,prestadorIds,overlaps:[...overlaps]})).digest('hex')
 };
}
export async function previewBatch(cfg,actor,body){
 const input=batchInput(cfg,body);
 return transaction(cfg,actor,null,false,async(db,user)=>{
  await assertCreationAccess(db,actor,user,input.v);
  retroactiveReason(user,input.v.dataServico,body.motivo);
  await assertActiveType(db,input.v);
  return inspectBatch(db,actor,user,input);
 });
}
export async function createBatch(cfg,actor,token,body){
 const input=batchInput(cfg,body,true),{v,observacao}=input;
 const {blocoId,confirmacao}=body;
 if(typeof blocoId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(blocoId)
   ||typeof confirmacao!=='string'||!/^[a-f0-9]{64}$/.test(confirmacao))fail('CONFIRMACAO_BLOCO_INVALIDA');
 const request={...input,motivo:typeof body.motivo==='string'?body.motivo.trim():null};
 return transaction(cfg,actor,token,true,async(db,user)=>{
  await assertCreationAccess(db,actor,user,v);
  // The existing audit log records the result in the same transaction as the contracts.
  const [previous]=await db.query(`SELECT TOP(1) DetalhesJson FROM Seguranca.Auditoria
   WHERE Entidade=N'ContratacaoBloco' AND EntidadeId=${identifier(actor)} AND Acao=N'PC04_BLOCO_CRIAR'
   AND JSON_VALUE(DetalhesJson,'$.blocoId')=${s(blocoId,36)} ORDER BY AuditoriaId DESC`);
  if(previous){
   const saved=JSON.parse(previous.DetalhesJson);
   if(json(saved.request)!==json(request))fail('CONFIRMACAO_BLOCO_INVALIDA',409);
   return saved.resultado;
  }
  const motivo=retroactiveReason(user,v.dataServico,body.motivo);
  await assertActiveType(db,v);
  const previa=await inspectBatch(db,actor,user,input);
  if(previa.confirmacao!==confirmacao)throw Object.assign(new PlanningError('PREVIA_BLOCO_ALTERADA',409),{previa});
  const registros=[];
  for(const prestador of previa.prestadores){
   const row=await insertContract(db,actor,{...v,prestadorId:identifier(prestador.id)},observacao,motivo,blocoId);
   registros.push({ContratacaoId:String(row.ContratacaoId),Numero:String(row.Numero),Prestador:prestador.nome});
  }
  const resultado={registros,valor:previa.valor,total:previa.total};
  await db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson)
   VALUES(N'ContratacaoBloco',${identifier(actor)},N'PC04_BLOCO_CRIAR',${identifier(actor)},${auditDetails(actor,{blocoId,request,resultado})})`);
  return resultado;
 });
}
export async function change(cfg,actor,token,id,action,body){
 identifier(id);const fields={previstos:['inicioPrevisto','fimPrevisto','motivo'],horarios:['entradaReal','saidaReal','motivo'],conferir:[],revisar:['valor','motivo'],cancelar:['motivo']};
 if(!Object.hasOwn(fields,action))fail('ACAO_INVALIDA');keys(body,['versao',...fields[action]]);version(body.versao);
 const why=['conferir','previstos'].includes(action)?null:reason(body.motivo),amount=action==='revisar'?money(body.valor):null;
 const saidaReal=body.saidaReal===''?null:body.saidaReal??null;
 if(action==='horarios')actualTimes(body.entradaReal,saidaReal);
 if(action==='previstos')period(body.inicioPrevisto,body.fimPrevisto,timestamp(body.inicioPrevisto).slice(0,10));
 return transaction(cfg,actor,token,true,async(db,user)=>{
  if(action==='conferir'&&!user.canRelease)fail('LIBERACAO_SEM_PERMISSAO',403);
  const previous=await record(db,actor,user,id,true,false,action==='conferir'?'1=1':null);
  if(Number(previous.Versao)!==body.versao)fail('REGISTRO_ALTERADO_ATUALIZE',409);
  const completarPonto=action==='horarios'&&canCompleteReleasedTime(previous);
  if(!completarPonto&&(yes(previous.LiberacaoBloqueada)||previous.Status==='LIBERADA'))fail('CONTRATACAO_LIBERADA_BLOQUEADA',409);
  if(!completarPonto&&previous.PagoEmUtc)fail('CONTRATACAO_PAGA_PRESERVADA',409);
  if(previous.Status==='CANCELADA')fail('CONTRATACAO_CANCELADA',409);
  if(previous.HorarioPendenteId&&['horarios','conferir','previstos'].includes(action))fail('HORARIOS_PENDENTES_APROVACAO',409);
  let set,motivo=why;
  const unrelease="Status='ABERTA',ValorLiberado=NULL,LiberadoEmUtc=NULL,ConferidoPor=NULL";
  if(action==='previstos'){
   const serviceDate=body.inicioPrevisto.slice(0,10);
   // Consumed tokens and real punches retain their original service-day context.
   if((previous.EntradaReal||previous.SaidaReal)&&serviceDate!==previous.DataServico)fail('DATA_COM_HORARIOS_REAIS',409);
   motivo=retroactiveReason(user,serviceDate,body.motivo,previous.DataServico);
   set=`DataServico='${serviceDate}',InicioPrevisto='${body.inicioPrevisto}:00',FimPrevisto='${body.fimPrevisto}:00'`;
  }else if(action==='horarios'){
   actualPeriod(body.entradaReal,saidaReal,previous);
   if(completarPonto){
    preservePunchedTime(previous,body.entradaReal,saidaReal);
    if(previous.EntradaReal&&saidaReal===null)fail('HORARIOS_REAIS_OBRIGATORIOS',409);
   }
   if(!user.admin&&!user.coordinator){
    const exitSql=saidaReal===null?'NULL':`'${saidaReal}:00'`;
    const request=(await db.query(`INSERT Operacao.ContratacaoHorarioSolicitacao(ContratacaoId,EntradaReal,SaidaReal,Motivo,SolicitanteId) OUTPUT inserted.SolicitacaoId VALUES(${identifier(id)},'${body.entradaReal}:00',${exitSql},${s(why,800)},${identifier(actor)})`))[0];
    if(!request)throw Error('Solicitacao nao persistida');
    await db.query(`UPDATE Operacao.Contratacao SET Versao=Versao+1 WHERE ContratacaoId=${identifier(id)} AND Versao=${body.versao}`);
    if(cfg.pc05)await invalidateTokens(db,id);
    await event(db,actor,id,'HORARIO_SOL',{solicitacaoId:String(request.SolicitacaoId),entradaReal:body.entradaReal,saidaReal,motivo:why});
    return {...await record(db,actor,user,id,true),HorarioSolicitado:true};
   }
   const hours=manualHoursSet(body.entradaReal,saidaReal,previous,completarPonto);
   set=completarPonto?hours:[hours,unrelease].filter(Boolean).join(',');
  }else if(action==='conferir'){
   assertReleaseReady(previous,user);
   let solicitacaoId;
   if(!yes(previous.PrazoMinimoCumprido)){
    if(!user.canReleaseEarly)fail('PRAZO_MINIMO_LIBERACAO',409);
    solicitacaoId=await updateEarlyReleaseDecision(db,actor,identifier(id),body.versao,true);
   }
   return release(db,cfg,actor,user,id,previous,solicitacaoId);
  }else if(action==='revisar')set=`Valor=${amount},${unrelease}`;
  else set="Status='CANCELADA',PreLiberada=0,ValorLiberado=NULL,LiberadoEmUtc=NULL,ConferidoPor=NULL";
  if(cfg.pc10&&!cfg.fin01)await contractMovements(db,actor,previous,action,previous.Valor,why);
  await db.query(`UPDATE Operacao.Contratacao SET ${set},Versao=Versao+1 WHERE ContratacaoId=${identifier(id)} AND Versao=${body.versao}`);
  if(action==='cancelar'&&previous.HorarioPendenteId)await db.query(`UPDATE Operacao.ContratacaoHorarioSolicitacao SET Status='CANCELADA',DecididoPor=${identifier(actor)},DecididoEmUtc=SYSUTCDATETIME() WHERE ContratacaoId=${identifier(id)} AND Status='PENDENTE'`);
  if(cfg.pc05&&['horarios','cancelar','previstos'].includes(action))await invalidateTokens(db,id);
  await event(db,actor,id,action.toUpperCase(),{antes:previous,motivo,...(action==='previstos'?{inicioPrevisto:body.inicioPrevisto,fimPrevisto:body.fimPrevisto,dataServico:body.inicioPrevisto.slice(0,10)}:{}),...(action==='horarios'?{entradaReal:body.entradaReal,saidaReal,origem:'MANUAL'}:{}),...(action==='revisar'?{valor:amount}:{})});
  return record(db,actor,user,id,true);
 });
}
async function invalidateTokens(db,id){await db.query(`UPDATE Operacao.ContratacaoToken SET InvalidadoEmUtc=SYSUTCDATETIME() WHERE ContratacaoId=${identifier(id)} AND ConsumidoEmUtc IS NULL AND InvalidadoEmUtc IS NULL`);}
export async function saveObservation(cfg,actor,token,id,body){
 const contract=identifier(id);
 keys(body,['texto','observacaoId']);
 if(typeof body.texto!=='string'||body.texto.length>800)fail('OBSERVACAO_INVALIDA');
 const texto=body.texto.trim(),expected=body.observacaoId??null;
 if(expected!==null&&(typeof expected!=='string'||!/^[1-9]\d{0,18}$/.test(expected)))fail('IDENTIFICADOR_INVALIDO');
 return transaction(cfg,actor,token,true,async(db,user)=>{
  const row=await record(db,actor,user,id,true);
  const previous=contractObservation((await db.query(observationQuery(contract)))[0]);
  if((previous?.id??null)!==expected)fail('OBSERVACAO_ALTERADA',409);
  if((previous?.texto??'')===texto)return previous;
  const payload=auditDetails(actor,{motivo:texto,versao:Number(row.Versao),status:row.Status,valor:row.Valor,valorLiberado:row.ValorLiberado});
  const [saved]=await db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson)
   OUTPUT CONVERT(varchar(20),inserted.AuditoriaId) ObservacaoId
   VALUES(N'Contratacao',${contract},N'PC04_OBSERVACAO',${identifier(actor)},${payload})`);
  return {id:saved.ObservacaoId,texto};
 });
}
export async function justifyPoint(cfg,actor,token,id,body){
 const contract=identifier(id);
 keys(body,['versao','batida','motivo','justificativaId']);
 const expected=version(body.versao),motivo=reason(body.motivo);
 if(typeof body.batida!=='string'||!Object.hasOwn(pointTypes,body.batida))fail('BATIDA_INVALIDA');
 const expectedNote=body.justificativaId==null?null:String(body.justificativaId);
 if(expectedNote!==null&&!/^[1-9]\d{0,18}$/.test(expectedNote))fail('IDENTIFICADOR_INVALIDO');
 return transaction(cfg,actor,token,true,async(db,user)=>{
  const row=await record(db,actor,user,id,true);
  if(Number(row.Versao)!==expected)fail('REGISTRO_ALTERADO_ATUALIZE',409);
  if(row.Status==='CANCELADA')fail('CONTRATACAO_CANCELADA',409);
  const point=pointDivergences(row).find(item=>item.batida===body.batida);
  if(!point)fail('BATIDA_SEM_DIVERGENCIA',409);
  const currentNote=row[`Ponto${pointTypes[body.batida].label}JustificativaId`];
  if((currentNote??null)!==expectedNote)fail('REGISTRO_ALTERADO_ATUALIZE',409);
  const {batida,previsto,real,desvioSegundos}=point;
  // A justification has its own revision and does not replace the version used by receipts or releases.
  const payload=auditDetails(actor,{batida,previsto,real,desvioSegundos,motivo,versao:expected,status:row.Status,valor:row.Valor,valorLiberado:row.ValorLiberado});
  const [saved]=await db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson)
   OUTPUT CONVERT(varchar(20),inserted.AuditoriaId) JustificativaId
   VALUES(N'Contratacao',${contract},N'PC04_ANOTAR_PONTO',${identifier(actor)},${payload})`);
  return {ContratacaoId:contract,justificativaId:saved.JustificativaId,motivo};
 });
}
function assertReleaseReady(row,user){
 if(row.Status!=='ABERTA'||yes(row.LiberacaoBloqueada)||row.PagoEmUtc)fail('CONTRATACAO_FECHADA',409);
 if(row.HorarioPendenteId)fail('HORARIOS_PENDENTES_APROVACAO',409);
 if((!row.EntradaReal||!row.SaidaReal)&&!(user.pontoAposLiberacao&&yes(row.PreLiberada)))fail('HORARIOS_REAIS_OBRIGATORIOS',409);
}
async function release(db,cfg,actor,user,id,previous,solicitacaoId){
 if(cfg.pc10&&!cfg.fin01)await contractMovements(db,actor,previous,'conferir',previous.Valor,null);
 const incomplete=user.pontoAposLiberacao&&yes(previous.PreLiberada)&&(!previous.EntradaReal||!previous.SaidaReal);
 await db.query(`UPDATE Operacao.Contratacao SET Status='LIBERADA',PreLiberada=0,LiberacaoBloqueada=1,ValorLiberado=Valor,
  LiberadoEmUtc=SYSUTCDATETIME(),ConferidoPor=${identifier(actor)}${incomplete?',VersaoLiberacaoSemPonto=Versao+1':''},Versao=Versao+1
  WHERE ContratacaoId=${identifier(id)} AND Versao=${Number(previous.Versao)}`);
 if(cfg.pc05)await invalidateTokens(db,id);
 await event(db,actor,id,'CONFERIR',{antes:previous,motivo:null,...(incomplete?{pontoPendente:true}:{}),...(solicitacaoId?{solicitacaoLiberacaoAntecipadaId:String(solicitacaoId)}:{})});
 return record(db,actor,user,id,true,false,'1=1');
}
async function auditEarlyRelease(db,actor,id,action,details){
 await db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson)
  VALUES(N'Contratacao',${id},N'PC04_${action}',${identifier(actor)},${s(json(details),'max')})`);
}
export async function requestEarlyRelease(cfg,actor,token,id,body){
 const contract=identifier(id);keys(body,['versao','motivo']);const expected=version(body.versao),motivo=reason(body.motivo);
 return transaction(cfg,actor,token,true,async(db,user)=>{
  if(!user.podeSolicitarAntecipacao)fail('ANTECIPACAO_SOMENTE_COORDENADOR',403);
  const row=await record(db,actor,user,id,true);
  if(Number(row.Versao)!==expected)fail('REGISTRO_ALTERADO_ATUALIZE',409);
  assertReleaseReady(row,user);
  if(yes(row.PrazoMinimoCumprido))fail('PRAZO_MINIMO_CUMPRIDO',409);
  if((await db.query(`SELECT SolicitacaoId FROM Operacao.ContratacaoLiberacaoAntecipada WHERE ContratacaoId=${contract} AND VersaoContratacao=${expected} AND Status='PENDENTE'`)).length)fail('ANTECIPACAO_JA_SOLICITADA',409);
  const [request]=await db.query(`INSERT Operacao.ContratacaoLiberacaoAntecipada(ContratacaoId,VersaoContratacao,SolicitanteId,Motivo)
   OUTPUT inserted.SolicitacaoId VALUES(${contract},${expected},${identifier(actor)},${s(motivo,800)})`);
  const solicitacaoId=String(request.SolicitacaoId);
  await auditEarlyRelease(db,actor,contract,'SOLICITAR_ANTECIPACAO',{solicitacaoId,versao:expected,motivo});
  return {ContratacaoId:contract,SolicitacaoId:solicitacaoId};
 });
}
export async function decideEarlyRelease(cfg,actor,token,id,requestId,body){
 const contract=identifier(id),request=identifier(requestId);keys(body,['versao','aprovar']);const expected=version(body.versao);
 if(typeof body.aprovar!=='boolean')fail('DECISAO_INVALIDA');
 return transaction(cfg,actor,token,true,async(db,user)=>{
  if(!user.canReleaseEarly)fail('ANTECIPACAO_SOMENTE_DIRETOR_ADMIN',403);
  const row=await record(db,actor,user,id,true,false,'1=1');
  if(Number(row.Versao)!==expected)fail('REGISTRO_ALTERADO_ATUALIZE',409);
  assertReleaseReady(row,user);
  if(yes(row.PrazoMinimoCumprido))fail('PRAZO_MINIMO_CUMPRIDO',409);
  if(!await updateEarlyReleaseDecision(db,actor,contract,expected,body.aprovar,request))fail('SOLICITACAO_INDISPONIVEL',409);
  if(body.aprovar)return release(db,cfg,actor,user,id,row,request);
  await auditEarlyRelease(db,actor,contract,'RECUSAR_ANTECIPACAO',{solicitacaoId:request,versao:expected});
  return row;
 });
}
async function updateEarlyReleaseDecision(db,actor,contract,version,approve,request){
 const [result]=await db.query(`UPDATE Operacao.ContratacaoLiberacaoAntecipada SET Status='${approve?'APROVADA':'NEGADA'}',DecididoPor=${identifier(actor)},DecididoEmUtc=SYSUTCDATETIME()
  OUTPUT inserted.SolicitacaoId WHERE ContratacaoId=${contract} AND VersaoContratacao=${version} AND Status='PENDENTE'${request?` AND SolicitacaoId=${request}`:''}`);
 return result?.SolicitacaoId;
}
export async function pendingHours(cfg,actor){return transaction(cfg,actor,null,false,async(db,user)=>{
 if(!user.admin&&!user.coordinator)fail('SOMENTE_ADM',403);
 const openTime=user.pontoAposLiberacao?` OR (${releasedTimeScope})`:'';
 return {registros:await db.query(`SELECT hs.SolicitacaoId,c.ContratacaoId,c.Numero,c.Versao,p.Nome Prestador,d.Nome Deposito,CONVERT(varchar(16),hs.EntradaReal,126) EntradaReal,CONVERT(varchar(16),hs.SaidaReal,126) SaidaReal,hs.Motivo,hs.SolicitanteId,u.Nome Solicitante FROM Operacao.ContratacaoHorarioSolicitacao hs JOIN Operacao.Contratacao c ON c.ContratacaoId=hs.ContratacaoId JOIN Cadastro.Prestador p ON p.PrestadorId=c.PrestadorId JOIN Cadastro.Deposito d ON d.DepositoId=c.DepositoId JOIN Seguranca.Usuario u ON u.UsuarioId=hs.SolicitanteId WHERE hs.Status='PENDENTE' AND ((c.Status='ABERTA' AND c.LiberacaoBloqueada=0)${openTime}) AND ${user.director?'1=1':scope(actor,user)} ORDER BY hs.CriadoEmUtc,hs.SolicitacaoId`)};
});}
export async function decideHours(cfg,actor,token,id,requestId,body){
 identifier(id);identifier(requestId);keys(body,['versao','aprovar']);version(body.versao);if(typeof body.aprovar!=='boolean')fail('DECISAO_INVALIDA');
 return transaction(cfg,actor,token,true,async(db,user)=>{
  if(!user.admin&&!user.coordinator)fail('SOMENTE_ADM',403);
  const previous=await record(db,actor,user,id,true,false,'1=1');
  if(Number(previous.Versao)!==body.versao)fail('REGISTRO_ALTERADO_ATUALIZE',409);
  const completarPonto=canCompleteReleasedTime(previous);
  if(!completarPonto&&(yes(previous.LiberacaoBloqueada)||previous.Status==='LIBERADA'))fail('CONTRATACAO_LIBERADA_BLOQUEADA',409);
  if(!completarPonto&&(previous.Status!=='ABERTA'||previous.PagoEmUtc))fail('CONTRATACAO_FECHADA',409);
  const request=(await db.query(`SELECT SolicitacaoId,SolicitanteId,Motivo,CONVERT(varchar(16),EntradaReal,126) EntradaReal,CONVERT(varchar(16),SaidaReal,126) SaidaReal FROM Operacao.ContratacaoHorarioSolicitacao WITH(UPDLOCK,HOLDLOCK) WHERE SolicitacaoId=${identifier(requestId)} AND ContratacaoId=${identifier(id)} AND Status='PENDENTE'`))[0];
  if(!request)fail('SOLICITACAO_INDISPONIVEL',409);
  if(body.aprovar){
   actualTimes(request.EntradaReal,request.SaidaReal);
   actualPeriod(request.EntradaReal,request.SaidaReal,previous);
   if(completarPonto)preservePunchedTime(previous,request.EntradaReal,request.SaidaReal);
  }
  await db.query(`UPDATE Operacao.ContratacaoHorarioSolicitacao SET Status='${body.aprovar?'APROVADA':'NEGADA'}',DecididoPor=${identifier(actor)},DecididoEmUtc=SYSUTCDATETIME() WHERE SolicitacaoId=${identifier(requestId)} AND ContratacaoId=${identifier(id)} AND Status='PENDENTE'`);
  const hours=body.aprovar?manualHoursSet(request.EntradaReal,request.SaidaReal,previous,completarPonto):'';
  await db.query(`UPDATE Operacao.Contratacao SET ${hours?hours+',':''}Versao=Versao+1 WHERE ContratacaoId=${identifier(id)} AND Versao=${body.versao}`);
  if(cfg.pc05&&body.aprovar)await invalidateTokens(db,id);
  await event(db,actor,id,body.aprovar?'HORARIO_APROV':'HORARIO_NEGADO',{solicitacaoId:String(requestId),solicitanteId:String(request.SolicitanteId),entradaReal:request.EntradaReal,saidaReal:request.SaidaReal,motivo:request.Motivo});
  return record(db,actor,user,id,true,false,'1=1');
 });
}
