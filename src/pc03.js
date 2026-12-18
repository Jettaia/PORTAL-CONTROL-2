import {withDb,intLiteral as n,nvarcharLiteral as s} from './auth-db.js';
import {localSupervisorSql,roleSql} from './access-policy.js';
import {assertMfa} from './b4.js';
import {PlanningError} from './b3.js';
const fail=(message,status=400)=>{throw new PlanningError(message,status);};
const yes=v=>v===true||v===1||v===1n||v==='1';
const cols='PrestadorId,Nome,CPF,Telefone,CNPJ,Ativo,Versao';
const commentColumns=alias=>`${alias}.Tipo ComentarioTipo,${alias}.Texto ComentarioTexto,CONVERT(varchar(16),CONVERT(binary(8),${alias}.Versao),2) ComentarioVersao`;
const keys=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail('CAMPOS_INVALIDOS');};
export function documentNumber(value){if(typeof value!=='string'||!(/^[\d.\-/\s]+$/).test(value))fail('DOCUMENTO_INVALIDO');const digits=value.replace(/\D/g,'');if(![11,14].includes(digits.length))fail('DOCUMENTO_INVALIDO');return digits;}
function input(body,editing){
 keys(body,['nome','documento','cpf','telefone','cnpj','depositos',...(editing?['ativo','versao']:[])]);
 const text=(key,max)=>{const value=body[key]??'';if(typeof value!=='string'||value.trim().length>max)fail('CAMPO_INVALIDO_'+key.toUpperCase());return value.trim();};
 if(body.cnpj!==undefined&&typeof body.cnpj!=='string')fail('CNPJ_INVALIDO');
 if(body.documento!==undefined&&(body.cpf!==undefined||body.cnpj!==undefined)||body.cpf&&body.cnpj)fail('DOCUMENTO_UNICO_OBRIGATORIO');
 const v={nome:text('nome',160),cpf:documentNumber(body.documento??body.cpf??body.cnpj),telefone:text('telefone',25),cnpj:''};
 if(!/^\S+\s+\S/.test(v.nome))fail('NOME_COMPLETO_OBRIGATORIO');
 if(editing){if(typeof body.ativo!=='boolean'||!Number.isSafeInteger(body.versao)||body.versao<1)fail('VERSAO_OU_SITUACAO_INVALIDA');v.ativo=body.ativo;v.versao=body.versao;}
 if(!editing||body.depositos!==undefined){if(!Array.isArray(body.depositos)||!editing&&!body.depositos.length||body.depositos.length>100||body.depositos.some(id=>typeof id!=='number'||!Number.isSafeInteger(id)||id<1)||new Set(body.depositos).size!==body.depositos.length)fail('DEPOSITOS_INVALIDAS');v.depositos=[...body.depositos].sort((a,b)=>a-b);}
 return v;
}
async function actorDb(db,actor){
 const uid=n(actor),u=(await db.query(`SELECT u.UsuarioId,CASE WHEN ${roleSql(uid,'ADMIN')} AND u.Perfil='ADMIN' THEN 1 ELSE 0 END Adm,CASE WHEN ${roleSql(uid,'GESTOR')} OR ${localSupervisorSql(uid)} THEN 1 ELSE 0 END Gestor,CASE WHEN ${roleSql(uid,'COORDENADOR')} THEN 1 ELSE 0 END Coordenador FROM Seguranca.Usuario u WITH(HOLDLOCK) WHERE u.UsuarioId=${uid} AND u.Ativo=1`))[0];
 if(!u||!yes(u.Adm)&&!yes(u.Gestor))fail('PERMISSAO_NEGADA',403);return {admin:yes(u.Adm),canComment:yes(u.Adm)||yes(u.Coordenador)};
}
const branchScope=(actor,admin,alias='f')=>admin?'1=1':`EXISTS(SELECT 1 FROM Seguranca.UsuarioDeposito uf WHERE uf.UsuarioId=${n(actor)} AND uf.DepositoId=${alias}.DepositoId AND uf.RevogadoEmUtc IS NULL)`;
const providerScope=(actor,admin)=>admin?'1=1':`EXISTS(SELECT 1 FROM Cadastro.PrestadorDeposito pf JOIN Cadastro.Deposito f ON f.DepositoId=pf.DepositoId WHERE pf.PrestadorId=p.PrestadorId AND pf.RevogadoEmUtc IS NULL AND ${branchScope(actor,false)})`;
async function branchDb(db,actor,admin,id,adding){
 if(!(await db.query(`SELECT f.DepositoId FROM Cadastro.Deposito f WITH(HOLDLOCK) WHERE f.DepositoId=${n(id)}${adding?' AND f.Ativo=1':''} AND ${branchScope(actor,admin)}`)).length)fail('DEPOSITO_NAO_AUTORIZADA',403);
}
async function audit(db,actor,id,action,details){await db.query(`INSERT Seguranca.Auditoria(Entidade,EntidadeId,Acao,AtorUsuarioId,DetalhesJson) VALUES(N'Prestador',${n(id)},N'PC03_${action}',${n(actor)},${s(JSON.stringify(details,(_key,value)=>typeof value==='bigint'?value.toString():value),'max')})`);}
async function mutate(cfg,actor,token,fn){return withDb(cfg,async db=>{
 await db.query('SET NOCOUNT ON;SET XACT_ABORT ON;SET LOCK_TIMEOUT 5000;SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;');await db.beginTransaction();
 try{
  const lock=(await db.query("DECLARE @r int;EXEC @r=sys.sp_getapplock @Resource='JettaControl.PC03',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=5000;SELECT @r R;"))[0];if(!lock||!Number.isInteger(Number(lock.R))||Number(lock.R)<0)fail('OPERACAO_OCUPADA',409);
  const u=await actorDb(db,actor);await assertMfa(db,actor,token,cfg);const result=await fn(db,u);await db.commit();return result;
 }catch(e){try{await db.rollback();}catch{}if(e.odbcErrors?.some(x=>[2601,2627].includes(Number(x.code))))fail('CPF_DUPLICADO',409);throw e;}
});}
export async function read(cfg,actor,documento){
 const exact=documento!==undefined?documentNumber(documento):null;
 return withDb(cfg,async db=>{
  const {admin,canComment}=await actorDb(db,actor);
  const podeComentar=cfg.prestadorComentarios===true&&canComment;
  // Exact identity lookup follows the same depot boundary as the list.
  const comment=podeComentar?`,${commentColumns('pc')}`:'';
  const commentJoin=podeComentar?' LEFT JOIN Cadastro.PrestadorComentario pc ON pc.PrestadorId=p.PrestadorId':'';
  const registros=await db.query(`SELECT ${cols.split(',').map(c=>'p.'+c).join(',')}${comment} FROM Cadastro.Prestador p${commentJoin} WHERE ${providerScope(actor,admin)}${exact?' AND p.CPF='+s(exact,14):''} ORDER BY p.Nome,p.PrestadorId`);
  const depositos=await db.query(`SELECT f.DepositoId,f.Nome,f.CentroCusto,f.Ativo FROM Cadastro.Deposito f WHERE ${branchScope(actor,admin)} ORDER BY f.Nome`);
  const vinculos=registros.length?await db.query(`SELECT pf.PrestadorId,pf.DepositoId FROM Cadastro.PrestadorDeposito pf JOIN Cadastro.Deposito f ON f.DepositoId=pf.DepositoId WHERE pf.PrestadorId IN(${registros.map(r=>n(r.PrestadorId)).join(',')}) AND pf.RevogadoEmUtc IS NULL AND ${branchScope(actor,admin)}`):[];
  return {pc03:true,podeEditar:true,podeComentar,adm:admin,registros,depositos,vinculos};
 });
}
export async function save(cfg,actor,token,body,id){
 const editing=id!==undefined,v=input(body,editing),target=editing?n(id):null;
 return mutate(cfg,actor,token,async(db,{admin})=>{
  let previous,previousBranches,added=[],removed=[];
  if(editing){
   previous=(await db.query(`SELECT ${cols} FROM Cadastro.Prestador WITH(UPDLOCK,HOLDLOCK) WHERE PrestadorId=${target}`))[0];if(!previous)fail('PRESTADOR_INDISPONIVEL',404);
   if(!admin&&!(await db.query(`SELECT 1 V FROM Cadastro.PrestadorDeposito pf JOIN Cadastro.Deposito f ON f.DepositoId=pf.DepositoId WHERE pf.PrestadorId=${target} AND pf.RevogadoEmUtc IS NULL AND ${branchScope(actor,false)}`)).length)fail('PRESTADOR_FORA_ESCOPO',403);
   if(!admin&&(previous.CPF!==v.cpf||yes(previous.Ativo)!==v.ativo))fail('SOMENTE_ADM',403);
   if(Number(previous.Versao)!==v.versao)fail('REGISTRO_ALTERADO_ATUALIZE',409);
   if(v.depositos){
    // Replace only visible links. Links belonging to other managers are preserved.
    previousBranches=(await db.query(`SELECT pf.DepositoId FROM Cadastro.PrestadorDeposito pf WITH(UPDLOCK,HOLDLOCK) JOIN Cadastro.Deposito f ON f.DepositoId=pf.DepositoId WHERE pf.PrestadorId=${target} AND pf.RevogadoEmUtc IS NULL AND ${branchScope(actor,admin)}`)).map(r=>Number(r.DepositoId));
    added=v.depositos.filter(id=>!previousBranches.includes(id));removed=previousBranches.filter(id=>!v.depositos.includes(id));
    if(added.length&&!v.ativo)fail('PRESTADOR_INATIVO',409);
    for(const branch of v.depositos)await branchDb(db,actor,admin,branch,added.includes(branch));
   }
  }else for(const branch of v.depositos)await branchDb(db,actor,admin,branch,true);
  if((await db.query(`SELECT PrestadorId FROM Cadastro.Prestador WITH(UPDLOCK,HOLDLOCK) WHERE CPF=${s(v.cpf,14)}${target?' AND PrestadorId<>'+target:''}`)).length)fail('CPF_DUPLICADO',409);
  let row;
  if(editing)row=(await db.query(`UPDATE Cadastro.Prestador SET Nome=${s(v.nome,160)},CPF=${s(v.cpf,14)},Telefone=${s(v.telefone,25)},CNPJ=${s(v.cnpj,14)},Ativo=${v.ativo?1:0},Versao=Versao+1 OUTPUT ${cols.split(',').map(c=>'inserted.'+c).join(',')} WHERE PrestadorId=${target}`))[0];
  else{
   row=(await db.query(`INSERT Cadastro.Prestador(Nome,CPF,Telefone,CNPJ) OUTPUT ${cols.split(',').map(c=>'inserted.'+c).join(',')} VALUES(${s(v.nome,160)},${s(v.cpf,14)},${s(v.telefone,25)},${s(v.cnpj,14)})`))[0];
   for(const branch of v.depositos)await linkDb(db,actor,row.PrestadorId,branch,true);
  }
  for(const branch of added){await linkDb(db,actor,row.PrestadorId,branch,true);await audit(db,actor,row.PrestadorId,'VINCULAR',{depositoId:String(branch),vinculado:true});}
  for(const branch of removed){await linkDb(db,actor,row.PrestadorId,branch,false);await audit(db,actor,row.PrestadorId,'DESVINCULAR',{depositoId:String(branch),vinculado:false});}
  await audit(db,actor,row.PrestadorId,editing?'EDITAR':'CRIAR',{antes:previous?{...previous,...(previousBranches?{depositos:previousBranches}:{})}:null,depois:v});return row;
 });
}
export async function saveComment(cfg,actor,token,id,body){
 if(cfg.prestadorComentarios!==true)fail('COMENTARIO_INDISPONIVEL',404);
 keys(body,['tipo','texto','versao']);
 const {tipo,versao}=body,target=n(id);
 const texto=typeof body.texto==='string'?body.texto.trim():body.texto;
 if(versao!==null&&(typeof versao!=='string'||!/^[0-9A-F]{16}$/.test(versao)))fail('COMENTARIO_INVALIDO');
 const removing=tipo===null&&texto===null;
 if(!removing&&(!['POSITIVO','NEGATIVO'].includes(tipo)||typeof texto!=='string'||!texto||texto.length>500))fail('COMENTARIO_INVALIDO');
 return mutate(cfg,actor,token,async(db,{admin,canComment})=>{
  if(!canComment)fail('PERMISSAO_NEGADA',403);
  const [provider]=await db.query(`SELECT p.PrestadorId FROM Cadastro.Prestador p WITH(HOLDLOCK) WHERE p.PrestadorId=${target} AND ${providerScope(actor,admin)}`);
  if(!provider)fail('PRESTADOR_INDISPONIVEL',404);
  const [previous]=await db.query(`SELECT ${commentColumns('pc')} FROM Cadastro.PrestadorComentario pc WITH(UPDLOCK,HOLDLOCK) WHERE pc.PrestadorId=${target}`);
  if((previous?.ComentarioVersao??null)!==versao)fail('COMENTARIO_ALTERADO_ATUALIZE',409);
  if(removing){
   if(previous){
    await db.query(`DELETE FROM Cadastro.PrestadorComentario WHERE PrestadorId=${target}`);
    await audit(db,actor,id,'COMENTARIO_REMOVER',{tipo:previous.ComentarioTipo});
   }
   return {ComentarioTipo:null,ComentarioTexto:null,ComentarioVersao:null};
  }
  if(previous?.ComentarioTipo===tipo&&previous.ComentarioTexto===texto)return previous;
  const output=commentColumns('inserted');
  const [comment]=await db.query(previous?`UPDATE Cadastro.PrestadorComentario SET Tipo='${tipo}',Texto=${s(texto,500)} OUTPUT ${output} WHERE PrestadorId=${target}`:
   `INSERT Cadastro.PrestadorComentario(PrestadorId,Tipo,Texto) OUTPUT ${output} VALUES(${target},'${tipo}',${s(texto,500)})`);
  await audit(db,actor,id,'COMENTARIO_SALVAR',{tipo,anterior:previous?.ComentarioTipo??null});
  return comment;
 });
}
async function linkDb(db,actor,id,branch,linked,touchVersion=false){
 const provider=n(id),deposito=n(branch),uid=n(actor);
 const version=touchVersion?`;IF @@ROWCOUNT>0 UPDATE Cadastro.Prestador SET Versao=Versao+1 WHERE PrestadorId=${provider};`:'';
 if(linked)await db.query(`IF EXISTS(SELECT 1 FROM Cadastro.PrestadorDeposito WHERE PrestadorId=${provider} AND DepositoId=${deposito}) UPDATE Cadastro.PrestadorDeposito SET RevogadoEmUtc=NULL,RevogadoPor=NULL,ConcedidoPor=${uid},ConcedidoEmUtc=SYSUTCDATETIME() WHERE PrestadorId=${provider} AND DepositoId=${deposito} AND RevogadoEmUtc IS NOT NULL;ELSE INSERT Cadastro.PrestadorDeposito(PrestadorId,DepositoId,ConcedidoPor) VALUES(${provider},${deposito},${uid});${version}`);
 else await db.query(`UPDATE Cadastro.PrestadorDeposito SET RevogadoEmUtc=SYSUTCDATETIME(),RevogadoPor=${uid} WHERE PrestadorId=${provider} AND DepositoId=${deposito} AND RevogadoEmUtc IS NULL${version}`);
}
export async function link(cfg,actor,token,id,branch,body){
 keys(body,['vinculado']);if(typeof body.vinculado!=='boolean')fail('VINCULO_INVALIDO');n(id);n(branch);
 return mutate(cfg,actor,token,async(db,{admin})=>{
  await branchDb(db,actor,admin,branch,body.vinculado);
  // Existing-provider links must start from a provider already visible to this
  // manager. Guessing an ID from another depot cannot import its identity.
  if(!admin&&!(await db.query(`SELECT 1 V FROM Cadastro.PrestadorDeposito pf WITH(HOLDLOCK) JOIN Cadastro.Deposito f ON f.DepositoId=pf.DepositoId AND f.Ativo=1 WHERE pf.PrestadorId=${n(id)} AND pf.RevogadoEmUtc IS NULL AND ${branchScope(actor,false)}`)).length)fail('PRESTADOR_FORA_ESCOPO',403);
  const row=(await db.query(`SELECT ${cols} FROM Cadastro.Prestador WITH(UPDLOCK,HOLDLOCK) WHERE PrestadorId=${n(id)}`))[0];if(!row)fail('PRESTADOR_INDISPONIVEL',404);
  if(body.vinculado&&!yes(row.Ativo))fail('PRESTADOR_INATIVO',409);
  await linkDb(db,actor,id,branch,body.vinculado,true);await audit(db,actor,id,body.vinculado?'VINCULAR':'DESVINCULAR',{depositoId:String(branch),vinculado:body.vinculado});return {ok:true};
 });
}
