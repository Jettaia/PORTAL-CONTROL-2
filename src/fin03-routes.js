import * as imports from './fin03-import.js';
import * as payments from './fin03.js';

function sendAttachment(res,file,disposition){
 const filename=encodeURIComponent(file.Nome).replace(/[!'()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase());
 res.set('Content-Type',file.Tipo)
  .set('Content-Disposition',disposition+"; filename*=UTF-8''"+filename)
  .set('Content-Security-Policy',"default-src 'none'; sandbox")
  .set('X-Content-Type-Options','nosniff')
  .send(Buffer.from(file.Conteudo));
}

export function mountSettlements(app,cfg,{session,sameOrigin}){
 const prefix='/api/financeiro/recibos/importacao';
 for(const [suffix,fn] of [['/previa',imports.preview],['/vincular',imports.bind],['/confirmar',imports.confirm]])app.post(prefix+suffix,sameOrigin,session,async(req,res)=>{try{res.set('Cache-Control','no-store').json(await fn(cfg,req.user.id,req.rawSession,req.body));}catch(e){error(res,e);}});
 app.get(prefix+'/:previa/paginas/:pagina',session,async(req,res)=>{try{res.set('Cache-Control','no-store').type('png').send(await imports.image(cfg,req.user.id,req.rawSession,req.params.previa,req.params.pagina));}catch(e){error(res,e);}});
 app.delete(prefix+'/:previa',sameOrigin,session,async(req,res)=>{try{res.json(await imports.discard(cfg,req.user.id,req.rawSession,req.params.previa));}catch(e){error(res,e);}});
 const route='/api/financeiro/contratacoes/:id';
 const error=(res,e)=>res.status(e.status||503).json({erro:e.status?e.message:'PAGAMENTO_INDISPONIVEL',...(e.status===400&&e.arquivo?{arquivo:e.arquivo}:{})});
 for(const [suffix,fn] of [['/pagamento',payments.confirm],['/pagamento/desfazer',payments.undo],['/pagamento/anexo',payments.replace]])app.post(route+suffix,sameOrigin,session,async(req,res)=>{try{res.json(await fn(cfg,req.user.id,req.rawSession,req.params.id,req.body));}catch(e){error(res,e);}});
 app.get(route+'/pagamento',session,async(req,res)=>{try{res.json(await payments.read(cfg,req.user.id,req.params.id));}catch(e){error(res,e);}});
 app.get(route+'/pagamento/recibo',session,async(req,res)=>{
  try{
   res.set('Cache-Control','no-store');
   const file=await payments.signedReceipt(cfg,req.user.id,req.params.id);
   sendAttachment(res,file,'inline');
  }catch(e){error(res,e);}
 });
 app.get(route+'/anexos/:anexoId',session,async(req,res)=>{
  try{
   const file=await payments.attachment(cfg,req.user.id,req.params.id,req.params.anexoId);
   sendAttachment(res,file,'attachment');
  }catch(e){error(res,e);}
 });
}
