(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const linkParams=new URLSearchParams(window.location.hash.slice(1));
 const linkMode=linkParams.has('chave'),linkKey=linkParams.get('chave');
 const invalidLink='Link de apontamento indisponível. Solicite o link atual ao gestor.';
 let busy=false,authorized=false,timer,choiceTimer,pending=null;
 const messages={TABLET_BLOQUEADO:'Tablet bloqueado após cinco tentativas inválidas. Solicite nova autorização ao gestor.',ENTRADA_OBRIGATORIA:'Registre a entrada antes de usar o token de saída.',TOKEN_INVALIDO:'Código indisponível para registro. Consulte o responsável.',HORARIO_FORA_DO_SERVICO:'O horário atual está fora da data do serviço. Consulte o responsável.',AUTORIZACAO_TABLET_INVALIDA:'Autorização expirada ou revogada. Solicite nova autorização ao gestor.',UTILIZE_PERFIL_EXCLUSIVO_TABLET:'Use um perfil exclusivo do tablet, sem sessão administrativa.',PAREAMENTO_INVALIDO:'Autorização inválida, expirada ou já utilizada. Solicite outra ao gestor.',TENTATIVAS_EXCEDIDAS:'Muitas tentativas. Aguarde antes de tentar novamente.'};
 const technical='Não foi possível confirmar o registro. Consulte o responsável antes de repetir.';
 Object.assign(messages,{
  CONFIRMACAO_PONTO_EXPIRADA:'Digite o código novamente para registrar o ponto.',
  TIPO_PONTO_INDISPONIVEL:'Este tipo de ponto está indisponível para este horário. Consulte o responsável.'
 });
 const choiceButtons=[...document.querySelectorAll('[data-point-type]')];
 function clearMessage(){clearTimeout(timer);$('message').textContent='';delete $('message').dataset.result;}
 function show(text,result){clearTimeout(timer);$('message').textContent=text;$('message').dataset.result=result||'';timer=setTimeout(()=>{$('message').textContent='';delete $('message').dataset.result;},12000);}
 function resetPoint(){
  clearTimeout(choiceTimer);pending=null;$('pointChoice').hidden=true;$('pointForm').hidden=false;
 }
 function state(active){authorized=active;resetPoint();$('operation').hidden=!active;$('pairForm').hidden=linkMode||active;$('code').value='';$('pairCode').value='';}
 function lock(value){busy=value;document.querySelectorAll('button,input').forEach(el=>{el.disabled=value;});}
 function responseError(result,status){return Object.assign(Error(messages[result.erro]||(status===429?messages.TENTATIVAS_EXCEDIDAS:technical)),{code:result.erro});}
 async function api(action,body){
  if(linkMode){
   const options={credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+linkKey}};
   if(body!==undefined)Object.assign(options,{method:'POST',headers:{...options.headers,'content-type':'application/json','x-jetta-request':'web'},body:JSON.stringify(body)});
   let response;
   try{response=await fetch(action==='status'?'/api/pc05/apontamento/status':'/api/pc05/apontamento',options);}catch{throw Error(technical);}
   const result=await response.json().catch(()=>({}));
   if(response.status===401){state(false);throw Error(invalidLink);}
   if(!response.ok&&!(response.status===409&&result.confirmarTipo))throw responseError(result,response.status);
   return result;
  }
  const response=await fetch('/api/pc05/tablet/'+action,{credentials:'same-origin',cache:'no-store',...(body!==undefined?{method:'POST',headers:{'content-type':'application/json','x-jetta-request':'web'},body:JSON.stringify(body)}:{})});const result=await response.json().catch(()=>({}));if(!response.ok&&!(response.status===409&&result.confirmarTipo)){if(response.status===401)state(false);throw responseError(result,response.status);}return result;}
 $('pairForm').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const pareamento=$('pairCode').value;$('pairCode').value='';lock(true);try{await api('habilitar',{pareamento});state(true);clearMessage();}catch(e){show(e.message,'error');}finally{lock(false);}});
 $('pairCode').addEventListener('input',()=>{const raw=$('pairCode').value;if(/^[0-9-]*$/.test(raw)){const digits=raw.replaceAll('-','');if(digits.length<=9)$('pairCode').value=digits.replace(/(\d{3})(?=\d)/g,'$1-');}});
 $('code').addEventListener('input',()=>{$('code').value=$('code').value.replace(/\D/g,'').slice(0,4);});
 document.querySelectorAll('[data-digit]').forEach(el=>el.addEventListener('click',()=>{if(!busy&&$('code').value.length<4)$('code').value+=el.dataset.digit;}));
 $('clear').addEventListener('click',()=>{$('code').value='';});$('erase').addEventListener('click',()=>{$('code').value=$('code').value.slice(0,-1);});
 async function submitPoint(tipo){
  lock(true);
  try{
   const result=await api('apontar',tipo?{...pending,tipo}:pending);
   if(result.confirmarTipo){
    pending.requisicaoId=result.requisicaoId;
    for(const button of choiceButtons)button.hidden=!result.opcoes.includes(button.dataset.pointType);
    clearMessage();$('pointForm').hidden=true;$('pointChoice').hidden=false;
    $('pointChoiceTitle').focus();
    clearTimeout(choiceTimer);
    choiceTimer=setTimeout(()=>{resetPoint();show(messages.CONFIRMACAO_PONTO_EXPIRADA,'error');},120000);
   }else{
    resetPoint();
    show(({ENTRADA:'Entrada registrada',SAIDA:'Saída registrada'})[result.tipo]||'Token aceito','success');
   }
  }catch(e){
   if(e.code==='CONFIRMACAO_PONTO_EXPIRADA'||e.code==='TIPO_PONTO_INDISPONIVEL')resetPoint();
   if(linkMode&&!authorized)linkMessage(invalidLink);else show(e.message,'error');
  }finally{lock(false);}
 }
 $('pointForm').addEventListener('submit',e=>{
  e.preventDefault();if(busy)return;
  const codigo=$('code').value;$('code').value='';
  if(!/^\d{4}$/.test(codigo)){show('Digite os quatro primeiros dígitos do CPF.','error');return;}
  if(!pending||pending.codigo!==codigo)pending={codigo,requisicaoId:crypto.randomUUID()};
  submitPoint();
 });
 for(const button of choiceButtons)button.addEventListener('click',()=>{if(!busy&&pending)submitPoint(button.dataset.pointType);});
 $('cancelPoint').addEventListener('click',()=>{resetPoint();clearMessage();$('code').focus();});
 function linkMessage(message){
  clearMessage();$('message').textContent=message;$('message').dataset.result='error';
 }
 async function checkLink(){
  if(busy)return;
  $('retryLink').hidden=true;
  if(!/^[a-f0-9]{64}$/.test(linkKey)){linkMessage(invalidLink);return;}
  lock(true);
  try{await api('status');state(true);clearMessage();}
  catch(e){
   linkMessage(e.message===invalidLink?invalidLink:'Não foi possível verificar o link. Tente novamente.');
   $('retryLink').hidden=e.message===invalidLink;
  }finally{lock(false);}
 }
 $('retryLink').onclick=checkLink;
 async function status(initial=false){if(busy||document.hidden)return;lock(true);try{await api('status');if(initial||!authorized)state(true);if(initial)clearMessage();}catch(e){state(false);if(initial)$('message').textContent='Solicite autorização ao gestor.';else show(e.message,'error');}finally{lock(false);}}
 if(linkMode)checkLink();else{status(true);setInterval(()=>{if(authorized)status();},10000);}
})();
