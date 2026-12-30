// PC-04: contracts. Authorization and version checks always remain server-side.
(()=>{
 const panel=document.getElementById('pc04Panel');if(!panel)return;
 const make=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
 const button=(text,action)=>{const el=make('button',text);el.type='button';if(action)el.addEventListener('click',action);return el;};
 const icon=name=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');path.setAttribute('d',({search:'M21 21l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',plus:'M12 5v14M5 12h14',download:'M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4',arrow:'m9 5 7 7-7 7',warning:'M12 3 2.5 20h19L12 3Zm0 6v5m0 3h.01'})[name]);svg.append(path);return svg;};
 let epoch=0,busy=false,catalog=null,record=null,pageCursor=null,pc05=false;
 let filters={},filterDraft={},filterTimer,advancedFiltersOpen=false;
 const defaultCountPeriod='90';
 const countPeriods=[['historico','Todo o histórico'],['15','Últimos 15 dias'],['30','Últimos 30 dias'],['90','Últimos 90 dias'],['6m','Últimos 6 meses']];
 let account=window.jettaAccount||null;
 let exclusionRequests=[],canExclude=false,canRejectExclusion=false;
 const releaseSelection=new Map();
 const releaseDialog=make('dialog');
 releaseDialog.className='pc04-dialog pc04-release-dialog';
 releaseDialog.setAttribute('aria-labelledby','pc04ReleaseTitle');
 let releaseRequest;
 const exclusionDialog=make('dialog');exclusionDialog.id='pc04ExclusionDialog';exclusionDialog.className='pc04-dialog pc04-exclusion-dialog';exclusionDialog.setAttribute('aria-labelledby','pc04ExclusionTitle');
 let exclusionFocus;
 function closeExclusion(force=false){if(writing&&!force)return;if(exclusionDialog.open)exclusionDialog.close();if(!force&&exclusionFocus?.isConnected)exclusionFocus.focus({preventScroll:true});}
 exclusionDialog.addEventListener('cancel',e=>{e.preventDefault();closeExclusion();});
 async function reviewExclusion(request){
  if(busy||!canExclude)return;const revision=epoch;lock(true);message.textContent='Consultando contratação...';
  try{const data=await api('/api/pc04/contratacoes/'+encodeURIComponent(request.ContratacaoId));if(revision!==epoch)return;lock(false);message.textContent='';openExclusion(data.registro,request);}catch(e){if(revision===epoch)message.textContent=e.message;}finally{if(revision===epoch)lock(false);}
 }
 function exclusionQueue(){
  const section=make('section');section.className='pc04-card pc04-approvals';section.id='pc04ExclusionQueue';section.append(make('h3','Solicitações de exclusão'));
  for(const r of exclusionRequests){const item=make('div');item.className='pc04-approval-item';item.append(make('h4','#'+r.Numero+' · '+r.Prestador),make('p',r.Deposito+' · Solicitado por '+r.Solicitante+' · '+(r.SolicitantePerfil||'Perfil autorizado')),make('p',r.Motivo),button('Analisar e excluir',()=>reviewExclusion(r)));section.append(item);}
  return section;
 }
 function openExclusion(r,request){
  if(busy)return;exclusionFocus=document.activeElement;exclusionDialog.replaceChildren();
  const direct=canExclude,header=make('header'),identity=make('div');header.className='pc04-dialog-header';const title=make('h2',request&&direct?'Excluir contratação solicitada':direct?'Excluir contratação':'Solicitar exclusão ao admin');title.id='pc04ExclusionTitle';identity.append(title,make('p','Contratação #'+r.Numero+' · '+r.Prestador));const cancel=button('',()=>closeExclusion());cancel.className='pc04-close';cancel.setAttribute('aria-label','Fechar exclusão');cancel.append(icon('plus'));header.append(identity,cancel);
  const body=make('div');body.className='pc04-dialog-body';const facts=make('dl');facts.className='pc04-exclusion-facts';
  const legacyPaid=!account?.fin01&&!!r.PagoEmUtc,paid=situation(r)==='PAGO'||legacyPaid;
  for(const [label,value]of [['Depósito',(r.Deposito||'—')+' · '+(r.CentroCusto||'—')],['Serviço',displayDate(r.DataServico)],['Valor combinado','R$ '+displayMoney(r.Valor)],['Situação',legacyPaid?'Paga':statusNames[situation(r)]||r.Status]]){const pair=make('div');pair.append(make('dt',label),make('dd',value));facts.append(pair);}body.append(facts);
  const note=make('p',direct?'A contratação e os registros financeiros vinculados serão removidos. A exclusão será registrada na auditoria.':'Sua solicitação será analisada antes de qualquer exclusão.');note.className='pc04-exclusion-note';body.append(note);
  if(r.Status==='LIBERADA'||r.PagoEmUtc){const impact=make('div');impact.className='pc04-exclusion-impact';impact.append(make('strong','Impacto no financeiro'),make('p','Os recibos, comprovantes, baixas e demais registros financeiros vinculados serão removidos das consultas e dos totais.'+(paid?' A exclusão do registro não desfaz o pagamento já realizado.':'')));body.append(impact);}
  if(request){const context=make('div');context.className='pc04-exclusion-impact';context.append(make('strong','Solicitado por '+request.Solicitante+' · '+(request.SolicitantePerfil||'Perfil autorizado')),make('p',request.Motivo));body.append(context);}
  const form=make('form');form.id='pc04ExclusionForm';const label=make('label',request?'Motivo da decisão':'Motivo '+(direct?'da exclusão':'da solicitação'));label.htmlFor='pc04ExclusionReason';const reason=make('textarea');reason.id='pc04ExclusionReason';reason.required=true;reason.maxLength=800;reason.rows=3;reason.placeholder='Descreva o motivo';form.append(label,reason);
  if(direct){const check=make('label','Confirmo a exclusão da contratação e de seus registros financeiros vinculados.');check.className='pc04-exclusion-check';const input=make('input');input.id='pc04ExclusionConfirm';input.type='checkbox';input.required=true;check.prepend(input);form.append(check);}
  const status=make('p');status.id='pc04ExclusionMessage';status.role='status';status.setAttribute('aria-live','polite');form.append(status);body.append(form);
  const footer=make('footer');footer.className='pc04-dialog-footer';const actions=make('div');actions.className='pc04-exclusion-actions';actions.append(button('Voltar',()=>closeExclusion()));
  if(request&&canRejectExclusion)actions.append(button('Recusar pedido',()=>{if(reason.reportValidity()&&reason.value.trim())submitExclusion('recusar');}));
  const confirm=button(direct?'Confirmar exclusão':'Enviar solicitação ao admin');confirm.type='submit';confirm.setAttribute('form',form.id);confirm.className=direct?'pc04-danger':'pc04-primary';actions.append(confirm);footer.append(make('span',direct?'Exclusão definitiva':'Exclusão mediante análise'),actions);exclusionDialog.append(header,body,footer);
  form.addEventListener('submit',e=>{e.preventDefault();if(!reason.value.trim()){reason.setCustomValidity('Informe o motivo.');reason.reportValidity();return;}submitExclusion(direct?'excluir':'solicitar-exclusao');});reason.addEventListener('input',()=>reason.setCustomValidity(''));
  async function submitExclusion(action){
   if(busy||writing)return;writing=true;const revision=epoch;lock(true);status.textContent='Verificando autorização...';let saved=false;
   try{if(window.jettaEnsureRecentMfa)await window.jettaEnsureRecentMfa();if(revision!==epoch)return;
    const path='/api/pc04/contratacoes/'+encodeURIComponent(r.ContratacaoId)+(action==='recusar'?'/exclusao/'+encodeURIComponent(request.SolicitacaoId)+'/recusar':'/'+action);
    await api(path,{versao:Number(r.Versao),motivo:reason.value.trim(),...(action==='excluir'?{confirmar:true,...(request?{solicitacaoId:String(request.SolicitacaoId)}:{})}:{})});saved=true;if(revision!==epoch)return;
    closeExclusion(true);await list(revision);if(revision!==epoch)return;
    message.textContent=action==='excluir'?'Contratação e registros financeiros vinculados excluídos.':action==='recusar'?'Pedido recusado. Contratação mantida.':'Solicitação de exclusão enviada.';window.dispatchEvent(new Event('jetta:notifications-refresh'));panel.querySelector('[data-pc04-search]')?.focus({preventScroll:true});
   }catch(e){if(revision===epoch){if(saved)message.textContent='Operação salva. Atualize a consulta. '+e.message;else status.textContent=e.message;}}
   finally{if(revision===epoch){writing=false;lock(false);}}
  }
  exclusionDialog.showModal();
 }
 const message=make('p');message.id='pc04Message';message.role='status';message.setAttribute('aria-live','polite');
 const content=make('div'),detail=make('section');detail.id='pc04Detail';
 let activeTab='resumo',writing=false,dialogBody,dialogTitle,dialogCaption,dialogTabs,dialogFooter,returnFocus;
 const dialog=make('dialog');dialog.id='pc04Dialog';dialog.className='pc04-dialog';dialog.setAttribute('aria-labelledby','pc04DialogTitle');
 const commentDialog=make('dialog');commentDialog.className='pc04-dialog pc04-provider-comment';commentDialog.setAttribute('aria-labelledby','pc04ProviderCommentTitle');
 const commentTypes={POSITIVO:{label:'Positivo',icon:'✓'},NEGATIVO:{label:'Negativo',icon:'!'}};
 function closeProviderComment(){if(commentDialog.open)commentDialog.close();commentDialog.replaceChildren();}
 function providerCommentFlag(row){
  const type=row.PrestadorComentarioTipo;
  if(!Object.hasOwn(commentTypes,type)||!row.PrestadorComentarioTexto)return null;
  const {label,icon}=commentTypes[type];
  const flag=button(icon,()=>{
   const header=make('header'),identity=make('div'),title=make('h2','Comentário do coordenador');
   header.className='pc04-dialog-header';title.id='pc04ProviderCommentTitle';
   const close=button('×',closeProviderComment);close.className='pc04-close';close.setAttribute('aria-label','Fechar comentário');close.autofocus=true;
   identity.append(title,make('p',row.Prestador));header.append(identity,close);
   const body=make('div'),badge=make('strong',label),text=make('p',row.PrestadorComentarioTexto);
   body.className='pc04-dialog-body';badge.className='pc04-comment-type';text.className='pc04-comment-text';
   body.append(badge,text);commentDialog.dataset.commentTone=type;
   commentDialog.replaceChildren(header,body);commentDialog.showModal();
  });
  flag.className='pc04-comment-flag';flag.dataset.commentTone=type;
  flag.title='Ver comentário '+label.toLowerCase();flag.setAttribute('aria-label',flag.title+' de '+row.Prestador);
  flag.setAttribute('aria-haspopup','dialog');
  return flag;
 }
 commentDialog.addEventListener('cancel',event=>{event.preventDefault();closeProviderComment();});
 const dialogMessage=()=>dialogBody?.prepend(message);
 const tabLabels={resumo:'Resumo',tokens:'Entrada e saída',horarios:'Horários',deposito:'Depósito',valor:'Valor',cancelamento:'Cancelamento',historico:'Histórico'};
 const detailRoute=()=>{const parts=location.hash.slice(1).split('/');return parts[0]==='contratacoes'&&/^[1-9]\d*$/.test(parts[1]||'')?{id:parts[1],tab:Object.hasOwn(tabLabels,parts[2])?parts[2]:'resumo'}:null;};
 function saveDetailRoute(id,tab='resumo'){if(location.hash.split('/')[0]!=='#contratacoes')return;const hash='#contratacoes'+(id?'/'+id+'/'+tab:'');if(location.hash!==hash)history.replaceState(null,'',location.pathname+location.search+hash);}
 function closeDialog(force=false,preserveRoute=false){if(writing&&!force)return;if(!preserveRoute)saveDetailRoute(null);epoch++;busy=false;writing=false;record=null;detail.replaceChildren();if(dialog.open)dialog.close();panel.prepend(message);message.textContent='';lock(false);if(!force&&returnFocus?.isConnected)returnFocus.focus({preventScroll:true});}
 dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
 function openDialog(title,caption='',mode='detail'){
  dialog.dataset.mode=mode;
  returnFocus=document.activeElement;dialog.replaceChildren();const header=make('header');header.className='pc04-dialog-header';const identity=make('div');dialogTitle=make('h2',title);dialogTitle.id='pc04DialogTitle';dialogCaption=make('p',caption);identity.append(dialogTitle,dialogCaption);const close=button('',()=>closeDialog());const closeSvg=document.createElementNS('http://www.w3.org/2000/svg','svg'),closePath=document.createElementNS('http://www.w3.org/2000/svg','path');closeSvg.setAttribute('viewBox','0 0 24 24');closeSvg.setAttribute('fill','none');closeSvg.setAttribute('stroke','currentColor');closeSvg.setAttribute('stroke-width','1.7');closeSvg.setAttribute('aria-hidden','true');closePath.setAttribute('d','m6 6 12 12M18 6 6 18');closeSvg.append(closePath);close.append(closeSvg);close.className='pc04-close';close.setAttribute('aria-label','Fechar contratação');header.append(identity,close);
  dialogTabs=make('div');dialogTabs.className='pc04-tabs';dialogTabs.setAttribute('role','tablist');dialogTabs.setAttribute('aria-label','Seções da contratação');dialogBody=make('div');dialogBody.className='pc04-dialog-body';dialogBody.append(message,detail);dialogFooter=make('footer');dialogFooter.className='pc04-dialog-footer';dialogFooter.append(make('span',''),button('Fechar',()=>closeDialog()));dialog.append(header,dialogTabs,dialogBody,dialogFooter);if(!dialog.open)dialog.showModal();
 }
 function selectTab(key,focus=false){
  activeTab=key;if(record)saveDetailRoute(record.ContratacaoId,key);
  dialogTabs.querySelectorAll('[role=tab]').forEach(b=>{const selected=b.dataset.tab===key;b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;if(selected&&focus)b.focus();});
  detail.querySelectorAll('[role=tabpanel]').forEach(p=>p.hidden=p.dataset.tab!==key);dialog.scrollTop=0;dialogBody.scrollTop=0;
 }
 function organizeDetail(r,data){
  const oldHeading=detail.querySelector(':scope > h3');oldHeading?.remove();dialogTitle.textContent='Contratação #'+r.Numero;dialogCaption.textContent=r.Prestador+' · '+(r.Deposito||'—');dialogFooter.firstChild.textContent=r.Prestador+' · #'+r.Numero;dialogTabs.replaceChildren();
  const groups={};for(const [key,label]of Object.entries(tabLabels)){const tab=button(label,()=>selectTab(key));tab.dataset.tab=key;tab.id='pc04Tab_'+key;tab.setAttribute('role','tab');tab.setAttribute('aria-controls','pc04Pane_'+key);tab.addEventListener('keydown',e=>{const keys=Object.keys(tabLabels),index=keys.indexOf(key);if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();selectTab(e.key==='Home'?keys[0]:e.key==='End'?keys.at(-1):keys[(index+(e.key==='ArrowRight'?1:-1)+keys.length)%keys.length],true);}});dialogTabs.append(tab);const pane=make('section');pane.id='pc04Pane_'+key;pane.dataset.tab=key;pane.setAttribute('role','tabpanel');pane.setAttribute('aria-labelledby',tab.id);groups[key]=pane;}
  for(const el of [...detail.children]){const title=el.querySelector('h3')?.textContent||'';const key=title==='Horários previstos'||title==='Horários reais manuais'||el.classList.contains('pc04-approval-item')||el.classList.contains('pc04-point')?'horarios':title==='Código de entrada e saída'?'tokens':el.classList.contains('pc04-depot-change')?'deposito':title==='Revisão do valor'?'valor':title==='Cancelamento da contratação'?'cancelamento':el.classList.contains('pc04-history')?'historico':'resumo';groups[key].append(el);}
  dialogCaption.textContent=r.Prestador;let context=dialogCaption.nextElementSibling;if(!context){context=make('small');dialogCaption.after(context);}context.textContent=(r.Deposito||'—')+' · '+(r.CentroCusto||'—')+' · '+displayDate(r.DataServico);const header=dialog.querySelector('.pc04-dialog-header');header.querySelector('.pc04-status-stack, .pc04-status')?.remove();header.insertBefore(statusBadges(situation(r)),header.lastChild);
  const facts=make('dl');facts.className='pc04-summary-primary';for(const [label,value]of [['Tipo de atividade',r.Tipo||'—'],['Gestor responsável',r.GestorResponsavel||'—'],['Data do serviço',displayDate(r.DataServico)],['Horário previsto',String(r.InicioPrevisto||'').slice(11,16)+' – '+String(r.FimPrevisto||'').slice(11,16)],['Horário real',r.EntradaReal?String(r.EntradaReal).slice(11,16)+' – '+(r.SaidaReal?String(r.SaidaReal).slice(11,16):'Não registrado'):'Não registrado'],['Valor combinado','R$ '+displayMoney(r.Valor)]]){const pair=make('div'),dd=make('dd',value);if(label==='Valor combinado')dd.className='pc04-total';pair.append(make('dt',label),dd);facts.append(pair);}groups.resumo.prepend(facts);const fullSummary=groups.resumo.querySelector('.pc04-summary');const extra=make('details');extra.className='pc04-extra-summary';extra.append(make('summary','Mais informações da contratação'),fullSummary);groups.resumo.append(extra);
  if(r.Observacao){const pair=make('div');pair.className='pc04-summary-observacao';pair.append(make('dt','Motivo da contratação'),make('dd',r.Observacao));facts.append(pair);}
  const amount=groups.valor.querySelector('form');if(amount){const current=make('div');current.className='pc04-current-value';current.append(make('span','Valor atual'),make('strong','R$ '+displayMoney(r.Valor)));const intro=make('p','Registre o novo valor e a justificativa. O valor anterior permanece no histórico.');intro.className='pc04-editor-intro';amount.before(intro,current);}
  const cancel=groups.cancelamento.querySelector('form');if(cancel){groups.cancelamento.querySelector('h3').textContent='Cancelar contratação';const intro=make('p','O cancelamento encerra esta contratação e preserva os dados e o histórico. Informe o motivo antes de confirmar.');intro.className='pc04-editor-intro';cancel.before(intro);const check=make('label','Confirmo o cancelamento desta contratação.');check.className='pc04-check';const input=make('input');input.type='checkbox';input.required=true;input.disabled=r.Status!=='ABERTA';if(input.disabled)input.dataset.unavailable='true';check.prepend(input);cancel.insertBefore(check,cancel.querySelector('button[type=submit]'));}
  const release=[...groups.resumo.querySelectorAll('button')].find(b=>b.textContent==='Conferir e liberar para pagamento');
  if(release){
   const semPonto=canReleaseWithoutTime(r,data)&&missingTime(r);
   const request=button('Conferir e liberar para pagamento');request.disabled=release.disabled;request.dataset.unavailable=release.dataset.unavailable;
   const confirmation=make('div');confirmation.className='pc04-release-confirm';confirmation.hidden=true;
   const effect=semPonto?'O ponto faltante poderá ser completado após o pagamento. Valor e cancelamento ficam bloqueados.':'Após liberar, horários, valor e cancelamento ficam bloqueados.';
   confirmation.append(make('p','Confirma a liberação de R$ '+displayMoney(r.Valor)+' para pagamento? '+effect));
   release.textContent='Confirmar liberação';
   const next=make('div');next.className='pc04-next-step';const note=release.nextElementSibling;
   const guidance=r.HorarioPendenteId?'Aguarde a decisão da supervisão sobre os horários.':semPonto?'Confira o valor antes de liberar. A contratação está pré-liberada e o ponto pode ser completado depois.':!r.EntradaReal?'Oriente o prestador a inserir os quatro primeiros dígitos do CPF no tablet ou informe os horários reais manualmente.':!r.SaidaReal?'Registre a saída para poder conferir e liberar o serviço.':'Confira os horários e o valor antes de liberar para pagamento.';
   next.append(make('h3','Próximo passo'),make('p',guidance));request.className='pc04-primary';release.className='pc04-primary';
   release.replaceWith(next);next.append(request,confirmation);if(note?.tagName==='P')next.append(note);
   confirmation.append(button('Voltar',()=>confirmation.hidden=true),release);request.onclick=()=>confirmation.hidden=false;
  }
  for(const [key,pane]of Object.entries(groups)){if(!pane.children.length)pane.append(make('p',key==='tokens'?'Código indisponível para este acesso ou situação.':key==='deposito'?'Alteração de depósito indisponível para este acesso ou situação.':key==='cancelamento'?'Cancelamento indisponível para este acesso ou situação.':'Nenhuma ação disponível nesta seção.'));detail.append(pane);}
  selectTab(activeTab);dialogMessage();
 }
 const tableSizeObserver=new ResizeObserver(entries=>{
  for(const {target:table} of entries){
   const wrap=table.parentElement, row=table.tBodies[0].rows[14];
   if(!wrap.clientWidth||!row||table.tBodies[0].rows.length<=15)continue;
   const height=row.getBoundingClientRect().bottom-table.getBoundingClientRect().top;
   wrap.style.maxHeight=Math.floor(height)+wrap.offsetHeight-wrap.clientHeight+'px';
  }
 });
 const errors={FILTRO_INVALIDO:'Confira os filtros informados.',DATA_INVALIDA:'Informe uma data válida para o filtro.',VALOR_INVALIDO:'Informe um valor com até duas casas decimais.',IDENTIFICADOR_INVALIDO:'Informe um número de contratação válido.',CAMPOS_INVALIDOS:'Confira os filtros informados.',GESTOR_RESPONSAVEL_FIXO:'Para o perfil Gestor, o responsável deve ser o próprio usuário conectado.',GESTOR_RESPONSAVEL_INDISPONIVEL:'Selecione um gestor ativo autorizado para o depósito.',GESTOR_NAO_AUTORIZADO:'Selecione um gestor ativo autorizado para o depósito.',REGISTRO_ALTERADO_ATUALIZE:'Outra pessoa alterou a contratação. Atualize a consulta antes de editar.',VERSAO_DESATUALIZADA:'Outra pessoa alterou a contratação. Atualize a consulta antes de editar.',CONTRATACAO_DUPLICADA:'Já existe contratação deste prestador para a data.',PRESTADOR_DATA_DUPLICADA:'Já existe contratação deste prestador para a data.',PERMISSAO_NEGADA:'Seu acesso não permite esta operação.',MFA_RECENTE_OBRIGATORIO:'Valide o MFA para continuar.',HORARIOS_REAIS_OBRIGATORIOS:'Registre a entrada e a saída reais antes de conferir.',PRESTADOR_JA_CONTRATADO_NA_DATA:'Já existe contratação deste prestador para a data.',DEPOSITO_NAO_AUTORIZADA:'Depósito inativo ou fora do seu acesso.',PRESTADOR_SEM_VINCULO_ATIVO:'Prestador inativo ou sem vínculo atual com o depósito.',TIPO_INATIVO:'Tipo de atividade inativo ou indisponível.',PERIODO_INVALIDO:'Confira a data e os horários previstos.',HORARIO_INVALIDO:'Confira os horários reais do serviço.',MOTIVO_OBRIGATORIO:'Informe o motivo da alteração.',HORARIOS_OBRIGATORIOS:'Registre a entrada e a saída reais antes de conferir.',CONTRATACAO_PAGA:'A contratação já foi paga. Esta alteração não está disponível.',CONTRATACOES_INDISPONIVEIS:'Não foi possível consultar ou salvar. Atualize a consulta antes de repetir.'};
 Object.assign(errors,{
  LIBERACAO_SEM_PERMISSAO:'Somente Coordenador, Diretor ou Admin pode liberar para pagamento.',
  PRAZO_MINIMO_LIBERACAO:'O Coordenador pode liberar após cinco horas da criação da contratação.',
  PRAZO_MINIMO_CUMPRIDO:'O prazo de cinco horas já terminou. Use a liberação normal.',
  ANTECIPACAO_JA_SOLICITADA:'Já existe uma solicitação de liberação antecipada aguardando análise.',
  ANTECIPACAO_SOMENTE_COORDENADOR:'Somente Coordenador pode solicitar liberação antecipada.',
  ANTECIPACAO_SOMENTE_DIRETOR_ADMIN:'Somente Diretor e Admin podem decidir a liberação antecipada.'
 });
 Object.assign(errors,{OBSERVACAO_INVALIDA:'Informe um motivo de até 800 caracteres.',CONTEXTO_CONTRATACAO_INDISPONIVEL:'O motivo da contratação está indisponível. Atualize a consulta.',DEPOSITO_INALTERADO:'Selecione um depósito diferente do atual.',CONTRATACAO_PAGA_PRESERVADA:'Contratação paga: alteração indisponível.',CONTRATACAO_CANCELADA:'Contratação cancelada: alteração indisponível.',PERIODO_FILTRO_INVALIDO:'A data final do filtro deve ser igual ou posterior à data inicial.',EXPORTACAO_MUITOS_REGISTROS:'Há muitos registros para exportar. Use filtros mais específicos e tente novamente.',DATA_COM_HORARIOS_REAIS:'A data da entrada prevista deve manter o dia dos horários reais já registrados.',ENTRADA_OBRIGATORIA:'O token de entrada precisa ser usado antes de gerar a saída.',TOKEN_INDISPONIVEL:'Não é possível gerar token para este horário ou situação.',PC05_INDISPONIVEL:'Tokens indisponíveis. Atualize a consulta.',AUTORIZACAO_TABLET_INVALIDA:'Autorização do tablet indisponível ou já revogada.'});
 Object.assign(errors,{HORARIOS_PENDENTES_APROVACAO:'Aguarde a aprovação ou recusa dos horários pela supervisão.',CONTRATACAO_LIBERADA_BLOQUEADA:'Esta contratação já foi liberada. Horários, valor e cancelamento estão bloqueados.',SOLICITACAO_INDISPONIVEL:'A solicitação já foi decidida ou não está mais disponível. Atualize a consulta.',SOMENTE_SUPERVISAO:'Acesso restrito à supervisão autorizada.',SOMENTE_ADM:'Somente admin pode executar esta ação.'});
 Object.assign(errors,{EXCLUSAO_JA_SOLICITADA:'Já existe uma solicitação de exclusão pendente para esta contratação. Atualize a consulta.',CONFIRMACAO_EXCLUSAO_OBRIGATORIA:'Confirme a exclusão da contratação e dos registros financeiros vinculados.',ADMIN_EXCLUI_DIRETAMENTE:'Seu acesso permite excluir diretamente após informar o motivo e confirmar.',COORDENADOR_EXCLUI_DIRETAMENTE:'Seu acesso permite excluir diretamente após informar o motivo e confirmar.',CONTRATACAO_INDISPONIVEL:'Contratação excluída ou indisponível para seu acesso. Atualize a consulta.'});
 Object.assign(errors,{
  CONTRATACAO_LIBERADA_BLOQUEADA:'A contratação já foi liberada.',
  CONTRATACAO_CANCELADA:'A contratação foi cancelada.',
  CONTRATACAO_PAGA_PRESERVADA:'A contratação já foi paga.',
  HORARIOS_PENDENTES_APROVACAO:'Os horários estão aguardando aprovação.'
 });
 Object.assign(errors,{PRESTADORES_INDISPONIVEIS:'Há prestadores indisponíveis neste depósito.',QUANTIDADE_PRESTADORES_INVALIDA:'Confira a quantidade de prestadores selecionados.',PRESTADORES_REPETIDOS:'Remova os prestadores repetidos.',CONFIRMACAO_BLOCO_INVALIDA:'A confirmação está inválida. Confira o bloco novamente.'});
 async function api(url,body,signal){const res=await (window.jettaProtectedFetch||fetch)(url,{credentials:'same-origin',cache:'no-store',signal,...(body?{method:'POST',headers:{'Content-Type':'application/json','x-jetta-request':'web'},body:JSON.stringify(body)}:{})});const out=await res.json().catch(()=>({}));if(!res.ok)throw Object.assign(Error(errors[out.erro]||(res.status>=500?'Falha técnica. Atualize a consulta antes de repetir.':out.erro||'Consulta indisponível para seu acesso.')),{status:res.status,code:out.erro,prestadorIds:out.prestadorIds,previa:out.previa});return out;}
 const money=value=>{const v=value.trim().replace(',','.');if(!/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(v))throw Error('Informe um valor com até duas casas decimais.');return v.includes('.')?v.padEnd(v.indexOf('.')+3,'0'):v+'.00';};
 const displayTime=value=>value?String(value).replace('T',' ').replace(/\.\d+Z?$/,''):'—';
 const displayMoney=value=>value===null||value===undefined?'—':String(value).replace('.',',');
 const displayDate=value=>{const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value??''));return match?`${match[3]}/${match[2]}/${match[1]}`:'—';};
 const readyForRelease='PRONTAS_PARA_LIBERAR';
 const pointLabel=batida=>batida==='ENTRADA'?'Entrada':'Saída';
 const statuses=[['ABERTA','Aberta','Abertas'],['PRE_LIBERADA','Pré-liberada','Pré-liberadas'],[readyForRelease,'Pronta para liberar','Prontas para liberar'],['LIBERADA','Liberada','Liberadas'],['PAGO','Pago','Pagas'],['CANCELADA','Cancelada','Canceladas']];
 const statusNames=Object.fromEntries(statuses.map(([status,label])=>[status,label]));
 const availableStatuses=()=>statuses.filter(([status])=>(!['PAGO','PRE_LIBERADA'].includes(status)||account?.fin01===true)&&(status!==readyForRelease||catalog?.podeOperar===true));
 const situation=row=>row.Situacao??row.Status;
 function statusBadge(status,label=statusNames[status]||status||'—'){const badge=make('span',label);badge.className='pc04-status pc04-status--'+(Object.hasOwn(statusNames,status)?status.toLowerCase():'neutra');return badge;}
 function statusBadges(status){
  if(status!=='PRE_LIBERADA')return statusBadge(status);
  const stack=make('span');stack.className='pc04-status-stack';
  stack.append(statusBadge('ABERTA','Aberto'),statusBadge(status,'Pré-liberado'));
  return stack;
 }
 const historyActions={DEPOSITO:'Depósito / centro de custo alterado',PREVISTOS:'Horários previstos atualizados',CRIAR:'Contratação criada',TOKEN_GERAR:'Token gerado',TOKEN_USAR:'Registro de ponto',PONTO_JUSTIFICAR:'Divergência de ponto justificada',OBSERVACAO:'Justificativa da contratação atualizada',HORARIOS:'Horários manuais registrados',HORARIO_SOL:'Horários enviados para aprovação',HORARIO_APROV:'Horários aprovados pela supervisão',HORARIO_NEGADO:'Horários negados pela supervisão',REVISAR:'Valor revisado',PRE_LIBERAR:'Contratação pré-liberada',PRE_RETIRAR:'Pré-liberação retirada',CONFERIR:'Liberada para pagamento',CANCELAR:'Contratação cancelada'};
 Object.assign(errors,{BATIDA_SEM_DIVERGENCIA:'Esta batida está dentro da tolerância. Atualize a contratação.',PRE_LIBERACAO_SEM_ALTERACAO:'A pré-liberação já foi atualizada.',OBSERVACAO_ALTERADA:'Outra pessoa atualizou a justificativa. Atualize a consulta antes de editar.'});
 const historyFormatter=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const serviceDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
 Object.assign(errors,{
  DATA_RETROATIVA_SOMENTE_ADMIN:'Somente administradores podem registrar uma data de serviço anterior a hoje. Solicite o lançamento ao admin.',
  MOTIVO_RETROATIVO_OBRIGATORIO:'Informe a justificativa da data retroativa.',
  SAIDA_REAL_JA_REGISTRADA:'A saída já foi registrada. Informe o horário de saída para salvar o ajuste.',
  PONTO_REGISTRADO_PRESERVADO:'Complete os horários faltantes. As batidas existentes ficam preservadas.'
 });
 function historyDate(value){if(!value)return null;const raw=String(value),date=new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(raw)?raw:raw+'Z');return Number.isFinite(date.getTime())?date:null;}
 function historySection(events){const section=make('section');section.className='pc04-card pc04-history';section.append(make('h3','Histórico'));const list=make('ol');list.className='pc04-history-list';
  for(const e of events){const item=make('li'),action=make('strong',historyActions[e.Acao||e.Tipo]||'Evento registrado'),identity=make('p'),role=make('span',e.AtorCargo||'Perfil não informado');role.className='pc04-history-role';identity.className='pc04-history-identity';identity.append(role,make('span',e.AtorNome||'Usuário não identificado'));const date=historyDate(e.CriadoEmUtc||e.EmUtc),time=make('time',date?historyFormatter.format(date).replace(', ',' às '):'Data não disponível');if(date)time.dateTime=date.toISOString();item.append(action,identity,time);
   if((e.Acao||e.Tipo)==='DEPOSITO'){try{const d=typeof e.DetalhesJson==='string'?JSON.parse(e.DetalhesJson):e.DetalhesJson;if(d?.antes&&d?.depositoDepois)item.append(make('p',(d.antes.Deposito||'Depósito '+d.antes.DepositoId)+' · '+(d.antes.CentroCusto||'Sem centro de custo')+' · #'+d.antes.Numero+' → '+(d.depositoDepois.nome||'Depósito '+d.depositoDepois.id)+' · '+(d.depositoDepois.centroCusto||'Sem centro de custo')+' · #'+d.depositoDepois.numero));}catch{}}
   if(e.Motivo){
    const reason=make('p');reason.className='pc04-history-reason';let label='Justificativa';
    if(e.Acao==='PONTO_JUSTIFICAR'){
     try{const details=typeof e.DetalhesJson==='string'?JSON.parse(e.DetalhesJson):e.DetalhesJson;if(details?.batida)label=pointLabel(details.batida);}catch{}
    }
    reason.append(make('strong',label+': '),document.createTextNode(e.Motivo));item.append(reason);
   }
   if(e.AtorIdentificacaoHistorica!==true&&Number(e.AtorIdentificacaoHistorica)!==1){const legacy=make('small','Identificação do cadastro atual; não registrada à época.');legacy.className='pc04-history-legacy';item.append(legacy);}list.append(item);
  }if(!events.length)section.append(make('p','Nenhum evento registrado.'));else section.append(list);return section;
 }
 function comparison(form,amount,context,watched=[]){
  const status=make('p','Informe depósito, atividade, data e valor para comparar.');status.dataset.pc07Comparison='';status.className='pc07-comparison';status.id=amount.id+'_media';status.role='status';status.setAttribute('aria-live','polite');amount.setAttribute('aria-describedby',status.id);form.append(status);
  let sequence=0,timer;const revision=epoch;
  const update=()=>{
   const request=++sequence;clearTimeout(timer);status.classList.remove('pc07-above');
   const params=context();let value;try{value=money(amount.value);}catch{status.textContent='Informe um valor válido para comparar.';return;}
   if(!params.depositoId||!params.tipoServicoId||!params.dataServico){status.textContent='Informe depósito, atividade, data e valor para comparar.';return;}
   status.textContent='Consultando média...';
   timer=setTimeout(async()=>{
    if(revision!==epoch||!status.isConnected||request!==sequence)return;
    try{
     const result=await api('/api/pc04/media?'+new URLSearchParams({...params,valor:value}));
     if(revision!==epoch||!status.isConnected||request!==sequence)return;
     if(result.media===null){status.textContent='Sem base para comparação · '+result.quantidade+' de '+result.minimo+' registros necessários.';return;}
     status.textContent=(result.acima?'Valor acima da média. ':'Valor dentro da média. ')+'Média: R$ '+displayMoney(result.media)+' · '+result.quantidade+' contratações. Últimos '+result.limite+' registros nos '+result.janelaDias+' dias anteriores ao serviço.'+(result.acima?' Você pode prosseguir com o valor combinado.':'');status.classList.toggle('pc07-above',result.acima===true);
    }catch{if(revision===epoch&&status.isConnected&&request===sequence)status.textContent='Não foi possível consultar a média. Você pode prosseguir e tentar a consulta novamente ao alterar o valor.';}
   },200);
  };
  for(const input of [amount,...watched]){input.addEventListener('input',update);input.addEventListener('change',update);}update();
 }
 function lock(value){busy=value;panel.querySelectorAll('button,input,select,textarea').forEach(el=>{el.disabled=value||el.dataset.unavailable==='true';});dialog.querySelectorAll('.pc04-close,.pc04-dialog-footer button').forEach(el=>el.disabled=writing);}
 function dateTimeField(form,key,label,required){
  const compact=key==='inicioPrevisto'||key==='fimPrevisto',id='pc04_'+key;
  const group=make('div'),title=make('span',label),controls=make('div');group.className='pc04-datetime-field';group.setAttribute('role','group');group.setAttribute('aria-labelledby',id+'_label');title.id=id+'_label';title.className='pc04-datetime-label';controls.className=compact?'pc04-datetime-compact':'pc04-datetime-parts';
  const value=make('input');value.type='hidden';value.id=id;value.name=key;
  const date=make('input'),time=make('input');date.type='date';date.id=id+'_date';date.required=required;date.min='0001-01-01';date.max='9999-12-31';date.setAttribute('aria-label',label+' — Data');
  time.type='text';time.id=id+'_time';time.required=required;time.inputMode='numeric';time.placeholder='HH:mm';time.maxLength=5;time.pattern='([01][0-9]|2[0-3]):[0-5][0-9]';time.title='Digite a hora de 00:00 a 23:59';time.autocomplete='off';time.setAttribute('aria-label',label+' — Hora');
  const sync=event=>{value.value=date.value&&date.validity.valid&&time.value&&time.validity.valid?date.value+'T'+time.value:'';if(event)value.dispatchEvent(new Event(event.type==='blur'?'change':event.type,{bubbles:true}));};
  const normalize=()=>{const raw=time.value;if(/^\d{3,4}$/.test(raw))time.value=raw.padStart(4,'0').replace(/(\d{2})(\d{2})/,'$1:$2');else if(/^\d{1,2}$/.test(raw)&&Number(raw)<24)time.value=raw.padStart(2,'0')+':00';else if(/^\d:\d{2}$/.test(raw))time.value='0'+raw;};
  date.addEventListener('input',sync);date.addEventListener('change',sync);
  time.addEventListener('input',event=>{if(/^\d{4}$/.test(time.value))normalize();sync(event);});time.addEventListener('blur',event=>{normalize();sync(event);});time.addEventListener('change',sync);
  if(compact)controls.append(date,time);else for(const [text,input]of [['Data',date],['Hora',time]]){const part=make('label',text);part.htmlFor=input.id;part.append(input);controls.append(part);}
  group.append(title,controls,value);form.append(group);
  return {
   dateInput:date,timeInput:time,sync,
   onChange(listener){value.addEventListener('input',listener);value.addEventListener('change',listener);},
   get value(){return value.value;},
   set value(next){date.value=String(next||'').slice(0,10);time.value=String(next||'').slice(11,16);sync();}
  };
 }
 function field(form,key,label,type='text',required=true){if(type==='datetime-local')return dateTimeField(form,key,label,required);const l=make('label',label),el=make(type==='select'?'select':type==='textarea'?'textarea':'input');el.id='pc04_'+key;el.name=key;if(!['select','textarea'].includes(type))el.type=type;el.required=required;if(type==='textarea')el.maxLength=800;l.append(el);form.append(l);return el;}
 function plannedPeriod(entry,exit){
  const exitDate=exit.dateInput,exitTime=exit.timeInput,entryTime=entry.timeInput,defaultMin=exitDate.min;
  const update=()=>{
   const entryDate=entry.dateInput.value;
   exitDate.min=entryDate||defaultMin;
   exitDate.setCustomValidity(exitDate.validity.rangeUnderflow?'A data de saída não pode ser anterior à entrada.':'');
   const sameDay=entryDate&&entryDate===exitDate.value;
   const hasTimes=entryTime.value&&exitTime.value&&!entryTime.validity.patternMismatch&&!exitTime.validity.patternMismatch;
   exitTime.setCustomValidity(sameDay&&hasTimes&&exitTime.value<=entryTime.value?'No mesmo dia, a hora de saída deve ser posterior à entrada.':'');
   exit.sync();
  };
  entry.onChange(update);
  exit.onChange(update);
  update();
 }
 function retroactiveFields(form,date,existingDate){
  const canBackdate=catalog?.podeLancarRetroativo===true;
  const reason=canBackdate?field(form,'motivoRetroativo','Justificativa da data retroativa','textarea',false):null;
  reason?.parentElement.classList.add('pc04-retroactive-reason');
  const update=()=>{
   const today=serviceDay.format(new Date()),unchanged=date.value===existingDate;
   const retroactive=!!date.value&&!unchanged&&date.value<today;
   if(reason){
    reason.parentElement.hidden=!retroactive;
    reason.required=retroactive;
    reason.setCustomValidity(retroactive&&!reason.value.trim()?errors.MOTIVO_RETROATIVO_OBRIGATORIO:'');
   }else{
    date.min=unchanged&&existingDate<today?existingDate:today;
    date.setCustomValidity(retroactive?errors.DATA_RETROATIVA_SOMENTE_ADMIN:'');
   }
   return retroactive;
  };
  // Update the date constraint before the datetime field syncs its hidden value.
  date.addEventListener('input',update,true);
  date.addEventListener('change',update,true);
  reason?.addEventListener('input',update);
  update();
  return ()=>{
   const retroactive=update();
   if(!form.reportValidity())return null;
   return retroactive&&reason?{motivo:reason.value.trim()}:{};
  };
 }
 function options(select,rows,key,label){select.replaceChildren(new Option('Selecione',''),...rows.map(r=>new Option(r[label],String(r[key]))));}
 function depotChangeSection(r){
  const section=make('section');section.className='pc04-card pc04-depot-change';section.append(make('h3','Depósito'));
  const linked=new Set((catalog?.prestadores||[]).filter(p=>String(p.PrestadorId)===String(r.PrestadorId)).map(p=>String(p.DepositoId)));
  const targets=(catalog?.depositos||[]).filter(d=>String(d.DepositoId)!==String(r.DepositoId)&&linked.has(String(d.DepositoId)));
  if(!targets.length){section.append(make('p','Nenhum outro depósito disponível com acesso permitido e vínculo ativo do prestador.'));return section;}
  const f=make('form');f.id='pc04DepotChangeForm';f.className='pc04-grid';
  const depot=field(f,'novoDepositoId','Novo depósito','select');options(depot,targets.map(d=>({...d,label:d.Nome+' · '+(d.CentroCusto||'Sem centro de custo')})),'DepositoId','label');
  depot.setAttribute('aria-label','Novo depósito');
  const manager=field(f,'novoGestorId','Gestor responsável no destino','select');manager.setAttribute('aria-label','Gestor responsável no destino');
  const reason=field(f,'motivoDeposito','Motivo da alteração de depósito','textarea');reason.parentElement.className='pc04-depot-reason';
  const status=make('p');status.className='pc04-depot-note';status.role='status';f.append(status);
  const save=button('Salvar alteração de depósito');save.type='submit';save.className='pc04-primary';
  const actions=make('div');actions.className='pc04-depot-actions';actions.append(save);f.append(actions);
  const fixed=account&&!['ADMIN','COORDENADOR'].some(role=>account.perfil===role||account.funcoes?.includes(role));
  const update=()=>{
   const allowed=(catalog.gestores||[]).filter(g=>String(g.DepositoId)===depot.value&&(!fixed||String(g.UsuarioId)===String(account.id)));
   options(manager,allowed,'UsuarioId','Nome');if(allowed.some(g=>String(g.UsuarioId)===String(r.GestorResponsavelId)))manager.value=String(r.GestorResponsavelId);if(fixed)manager.value=String(account.id);
   manager.disabled=!!fixed;manager.dataset.unavailable=String(!!fixed);save.disabled=!allowed.length;save.dataset.unavailable=String(!allowed.length);
   status.textContent=depot.value&&!allowed.length?'Não há gestor responsável disponível para este destino.':'';
  };
  depot.addEventListener('change',update);update();section.append(f);
  f.addEventListener('submit',e=>{e.preventDefault();if(busy||save.disabled)return;if(!reason.value.trim()){reason.setCustomValidity('Informe o motivo da alteração.');reason.reportValidity();return;}writeAction('deposito',{depositoId:depot.value,gestorId:manager.value,motivo:reason.value.trim()},'Depósito / centro de custo atualizado.');});reason.addEventListener('input',()=>reason.setCustomValidity(''));
  return section;
 }
 function form(title){const section=make('section');section.className='pc04-card';section.append(make('h3',title));const f=make('form');f.className='pc04-grid';section.append(f);return {section,form:f};}
 function disableSection(section){section.classList.add('pc04-locked');for(const control of section.querySelectorAll('button,input,select,textarea')){control.dataset.unavailable='true';control.disabled=true;}}
 function approvalQueue(rows){const section=make('section');section.id='pc04ManualQueue';section.className='pc04-card pc04-approvals';section.append(make('h3','Horários aguardando aprovação'));if(!rows.length)section.append(make('p','Nenhum horário aguardando aprovação.'));for(const r of rows){const item=make('article');item.className='pc04-approval-item';item.append(make('h4','Contratação '+r.Numero+' · '+r.Prestador+' · '+r.Deposito),make('p','Solicitante: '+(r.Solicitante||'—')),make('p','Entrada: '+displayTime(r.EntradaReal)+' · Saída: '+displayTime(r.SaidaReal)),make('p',r.Motivo),button('Abrir solicitação '+r.SolicitacaoId,()=>open(r.ContratacaoId,'horarios')));section.append(item);}return section;}
 function approvalDetails(data,blocked){for(const r of data.solicitacoesHorarios||[]){const section=make('section');section.className='pc04-card pc04-approval-item';section.append(make('h3','Solicitação de horários #'+r.SolicitacaoId),make('p','Situação: '+r.Status),make('p','Solicitante: '+(r.Solicitante||'—')),make('p','Entrada solicitada: '+displayTime(r.EntradaReal)),make('p','Saída solicitada: '+displayTime(r.SaidaReal)),make('h4','Justificativa'),make('p',r.Motivo));if(r.Status==='PENDENTE'){section.classList.add('pc04-approval-pending');section.append(make('p','Aguardando aprovação da supervisão. Os horários válidos só mudam após a aprovação.'));if(data.podeAprovarHorarios===true&&!blocked){const actions=make('div');actions.className='pc04-approval-actions';for(const [approve,label,text]of [[true,'Aprovar horários','Horários aprovados.'],[false,'Negar horários','Horários negados. Os horários válidos foram preservados.']]){const b=button(label,()=>write('/api/pc04/contratacoes/'+encodeURIComponent(record.ContratacaoId)+'/horarios/'+encodeURIComponent(r.SolicitacaoId)+'/decidir',{versao:Number(record.Versao),aprovar:approve},text));if(!approve)b.className='pc04-danger';actions.append(b);}section.append(actions);}}detail.append(section);}}
 function mount(){panel.replaceChildren();panel.append(message,content,dialog,exclusionDialog,releaseDialog,commentDialog);}
 function createDialog(){if(busy||!catalog?.podeOperar)return;clearTimeout(filterTimer);record=null;activeTab='resumo';const create=creation();create.querySelector('h3')?.remove();detail.replaceChildren(create);message.textContent='';openDialog('Nova contratação','','create');dialogTabs.hidden=true;}
 function keepCheckboxPickerFocus(choices){
  choices.addEventListener('mousedown',event=>{
   // Mantém o foco no seletor até o clique do rótulo alcançar o checkbox.
   const checkbox=event.target.closest('label')?.control;
   if(checkbox?.type==='checkbox'&&event.target!==checkbox)event.preventDefault();
  });
 }
 function checkboxFilter({kind,key,items,current,label,group,empty,clear,apply,multiple}){
  const picker=make('details');picker.className=`pc04-checkbox-filter pc04-${kind}-picker`;picker.name='pc04-filtros-multiplos';
  const summary=make('summary');summary.setAttribute('aria-label',label);
  const caption=make('span');summary.append(caption);
  const options=make('div');options.className='pc04-checkbox-options';
  const choices=make('div');choices.className='pc04-checkbox-choices';choices.setAttribute('role','group');choices.setAttribute('aria-label',group);
  keepCheckboxPickerFocus(choices);
  const selected=new Set((current||'').split(','));
  const update=()=>{
   const active=items.filter(([value])=>selected.has(value));
   const names=active.map(([,name])=>name);
   filterDraft[key]=active.map(([value])=>value).join(',');
   caption.textContent=names.length>1?multiple(names.length):names[0]||empty;
   summary.title=names.join(', ')||empty;
   summary.setAttribute('aria-description',summary.title);
  };
  for(const [value,name] of items){
   const option=make('label'),input=make('input');input.type='checkbox';input.value=value;input.checked=selected.has(value);
   input.addEventListener('change',()=>{if(input.checked)selected.add(value);else selected.delete(value);update();});
   option.append(input,make('span',name));choices.append(option);
  }
  const applySelection=async()=>{
   picker.open=false;summary.focus({preventScroll:true});
   const revision=epoch+1;
   await applyFilters();
   if(revision===epoch&&document.activeElement===document.body)panel.querySelector(`.pc04-${kind}-picker > summary`)?.focus({preventScroll:true});
  };
  const actions=make('div');actions.className='pc04-checkbox-actions';
  actions.append(button(clear,()=>{for(const input of choices.querySelectorAll('input'))input.checked=false;selected.clear();update();applySelection();}),button(apply,applySelection));
  options.append(choices,actions);picker.append(summary,options);update();
  picker.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();picker.open=false;summary.focus();}});return picker;
 }
 function depotPicker(){
  const depots=catalog.depositosFiltro||catalog.depositos||[];
  const current=filterDraft.depositoIds||filterDraft.depositoId;
  delete filterDraft.depositoId;
  return checkboxFilter({kind:'depot',key:'depositoIds',items:depots.map(d=>[String(d.DepositoId),d.Nome]),
   current,label:'Filtrar por depósitos',group:'Depósitos',empty:'Todos os depósitos',
   clear:'Todos os depósitos',apply:'Aplicar depósitos',multiple:count=>count+' depósitos selecionados'});
 }
 function situationPicker(){
  const items=availableStatuses().map(([value,name])=>[value,value===readyForRelease&&catalog?.supervisaoGlobal?'Prontas para liberar em todos os depósitos':name]);
  return checkboxFilter({kind:'situation',key:'situacao',items,current:filterDraft.situacao,label:'Filtrar por Situação',
   group:'Situações',empty:'Situação',clear:'Todas, exceto canceladas',apply:'Aplicar situações',multiple:count=>count+' situações'});
 }
 function filtersBar(){
  const wrap=make('div');wrap.className='pc04-filters';const primary=make('div');primary.className='pc04-filter-primary';const advanced=make('details');advanced.className='pc04-filter-advanced';advanced.append(make('summary','Mais filtros'));const fields=make('div');fields.className='pc04-filter-fields';
  function inputFor(key,title,type){const label=make('label',title),input=make(type==='select'?'select':'input');input.dataset.pc04Filter=key;input.name=key;input.setAttribute('aria-label','Filtrar por '+title);
   if(type==='select'){
    for(const [value,text]of countPeriods)input.append(new Option(text,value));
   }
   else{input.type=type;input.maxLength=key==='numero'?16:key==='valor'?19:150;if(type==='text')input.placeholder=key==='prestador'?'Buscar prestador':key==='numero'?'Número da contratação':key==='valor'?'Ex.: 100,00':'Parte do nome';if(key==='numero')input.inputMode='numeric';if(key==='valor')input.inputMode='decimal';if(type==='date'){input.min='2000-01-01';input.max='9998-12-31';}}
   input.value=filterDraft[key]??(key==='periodoContagem'?defaultCountPeriod:'');input.addEventListener('input',e=>{filterDraft[key]=input.value;if(!e.isComposing&&type==='text')scheduleFilters(350);});input.addEventListener('compositionend',()=>{filterDraft[key]=input.value;scheduleFilters(350);});input.addEventListener('change',()=>{filterDraft[key]=input.value;scheduleFilters(0);});input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();applyFilters();}});label.append(input);return label;
  }
  const search=make('label');search.className='pc04-quick-search';const query=make('input');query.type='search';query.placeholder='Buscar prestador ou nº';query.setAttribute('aria-label','Buscar prestador ou número');query.dataset.pc04Search='';query.value=filterDraft.prestador||filterDraft.numero||'';const updateSearch=e=>{const text=query.value.trim(),numeric=/^\d+$/.test(text);delete filterDraft.prestador;delete filterDraft.numero;if(text)filterDraft[numeric?'numero':'prestador']=text;for(const key of ['prestador','numero']){const input=fields.querySelector('[data-pc04-filter='+key+']');if(input)input.value=filterDraft[key]||'';}if(!e.isComposing)scheduleFilters(350);};query.addEventListener('input',updateSearch);query.addEventListener('compositionend',updateSearch);query.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();applyFilters();}});search.append(icon('search'),query);primary.append(search);
  const countPeriod=inputFor('periodoContagem','Período do total','select');
  countPeriod.querySelector('select').setAttribute('aria-label','Filtrar por Período do total de contratações');
  countPeriod.className='pc04-compact-filter pc04-count-period';
  primary.append(depotPicker(),situationPicker(),countPeriod);
  if(Object.keys(filters).length){const clear=button('Limpar filtros',()=>applyFilters(true));clear.className='pc04-clear';clear.hidden=advancedFiltersOpen;primary.append(clear);}
  for(const [key,title,type]of filterColumns){if(type==='period'){const range=make('div');range.className='pc04-date-range';range.append(inputFor('inicio','Data do serviço desde','date'),inputFor('fim','Data do serviço até','date'));fields.append(range);}else fields.append(inputFor(key,title,type));}
  const apply=make('div');apply.className='pc04-apply';apply.append(button('Aplicar filtros',()=>applyFilters()),button('Limpar filtros',()=>applyFilters(true)));advanced.append(fields,apply);advanced.open=advancedFiltersOpen;advanced.addEventListener('toggle',()=>{if(advanced.isConnected){advancedFiltersOpen=advanced.open;const clear=primary.querySelector('.pc04-clear');if(clear)clear.hidden=advanced.open;}});wrap.append(primary,advanced);return wrap;
 }
 const providersFor=depositoId=>catalog.prestadores.filter(p=>String(p.DepositoId)===depositoId);
 function matchingProviders(providers,query){
  const term=query.trim().toLocaleLowerCase('pt-BR'),digits=term.replace(/\D/g,'');
  return providers.filter(p=>!term||p.Nome.toLocaleLowerCase('pt-BR').includes(term)||(digits&&String(p.CPF).replace(/\D/g,'').includes(digits)));
 }
 function batchPicker(depot,limit){
  const group=make('fieldset');group.className='pc04-batch-picker';group.hidden=true;
  const fields=make('div');fields.className='pc04-batch-picker-fields';
  const search=field(fields,'prestadoresBusca','Buscar por nome ou CPF','search',false);
  search.autocomplete='off';
  const count=make('p');count.role='status';
  const list=make('div');list.className='pc04-batch-options';
  group.append(make('legend','Prestadores'),fields,count,list);
  const selected=new Set();
  const updateCount=()=>{count.textContent=selected.size+(selected.size===1?' prestador selecionado':' prestadores selecionados');};
  const render=()=>{
   updateCount();
   const rows=matchingProviders(providersFor(depot.value),search.value);
   list.replaceChildren();
   for(const p of rows){
    const id=String(p.PrestadorId),label=make('label'),check=make('input');
    check.type='checkbox';check.checked=selected.has(id);
    const text=make('span');text.append(make('strong',p.Nome),make('small',p.CPF));
    label.append(check,text);list.append(label);
    check.addEventListener('change',()=>{
     if(check.checked&&selected.size>=limit){
      check.checked=false;count.textContent='Selecione até '+limit+' prestadores por bloco.';return;
     }
     if(check.checked)selected.add(id);else selected.delete(id);
     updateCount();
    });
   }
   if(!rows.length)list.append(make('p',search.value?'Nenhum prestador encontrado.':'Nenhum prestador ativo neste depósito.'));
  };
  search.addEventListener('input',render);
  depot.addEventListener('change',()=>{selected.clear();search.value='';if(!group.hidden)render();});
  return {group,search,selected,render};
 }
 const batchMoney=value=>{
  const [whole,cents]=value.split('.');
  return 'R$ '+BigInt(whole).toLocaleString('pt-BR')+','+cents;
 };
 const batchCount=n=>n+(n===1?' contratação':' contratações');
 function batchReview(container,f,feedback,depot){
  const review=make('section');review.className='pc04-batch-review';review.hidden=true;container.append(review);
  let lastForm,lastId;
  const unavailable=err=>{
   const ids=new Set(err.prestadorIds||[]);
   const names=providersFor(depot.value).filter(p=>ids.has(String(p.PrestadorId))).map(p=>p.Nome);
   return names.length?'Prestadores indisponíveis: '+names.join(', ')+'. Desmarque esses prestadores para continuar.':err.message;
  };
  const edit=()=>{review.hidden=true;f.hidden=false;f.querySelector('button[type=submit]').focus();};
  const show=(title,...contents)=>{
   const heading=make('h3',title);heading.tabIndex=-1;
   f.hidden=true;review.hidden=false;review.replaceChildren(heading,...contents);
   dialog.scrollTop=0;dialogBody.scrollTop=0;heading.focus();
  };
  const showPreview=(body,previa,labels,notice='')=>{
   const n=previa.prestadores.length;
   const brief=make('p',labels.join(' · '));
   const [startDay,startTime]=body.inicioPrevisto.split('T'),[endDay,endTime]=body.fimPrevisto.split('T');
   const period=make('p',displayDate(startDay)+' às '+startTime+' até '+(startDay===endDay?'':displayDate(endDay)+' às ')+endTime);
   const total=make('strong',n+' × '+batchMoney(previa.valor)+' por prestador = '+batchMoney(previa.total));
   total.className='pc04-batch-total';
   const rows=make('ul');rows.className='pc04-batch-names';
   for(const p of previa.prestadores){
    const row=make('li');row.append(make('span',p.nome));
    if(p.sobreposicao){const warning=make('small','Horário sobreposto');warning.className='pc04-batch-warning';row.append(warning);}
    rows.append(row);
   }
   const status=make('p',notice);status.role='status';
   const actions=make('div');actions.className='pc04-create-actions';
   const back=button('Voltar e editar',edit),confirm=button('Criar '+batchCount(n),async()=>{
    if(busy)return;
    const revision=epoch;
    writing=true;lock(true);status.textContent='Verificando autorização...';
    try{
     if(window.jettaEnsureRecentMfa)await window.jettaEnsureRecentMfa();
     if(revision!==epoch)return;
     const {resultado}=await api('/api/pc04/contratacoes/bloco',{...body,blocoId:lastId,confirmacao:previa.confirmacao});
     if(revision!==epoch)return;
     const created=make('ul');created.className='pc04-batch-names';
     for(const r of resultado.registros)created.append(make('li','#'+r.Numero+' · '+r.Prestador));
     const done=resultado.registros.length===1?'1 contratação criada.':batchCount(resultado.registros.length)+' criadas.';
     const reloadStatus=make('p');reloadStatus.role='status';
     const close=button('Voltar às contratações',()=>{closeDialog();message.textContent=done;});
     close.className='pc04-primary';
     show(done,make('p','Total do bloco: '+batchMoney(resultado.total)),created,reloadStatus,close);
     close.disabled=true;
     pageCursor=null;
     window.dispatchEvent(new Event('jetta:notifications-refresh'));
     try{await list(revision);}catch{if(revision===epoch)reloadStatus.textContent='Atualize a consulta para ver o bloco na tabela.';}
    }catch(err){
     if(revision!==epoch)return;
     if(err.code==='PREVIA_BLOCO_ALTERADA'&&err.previa)showPreview(body,err.previa,labels,'Os horários mudaram desde a conferência. Revise a lista e confirme novamente.');
     else if(err.code==='PRESTADORES_INDISPONIVEIS'){feedback.textContent=unavailable(err);edit();feedback.focus();}
     else status.textContent=err.message;
    }finally{if(revision===epoch){writing=false;lock(false);}}
   });
   confirm.className='pc04-primary';actions.append(back,confirm);
   const note=previa.prestadores.some(p=>p.sobreposicao)?[make('p','Confira os prestadores que já têm uma contratação no mesmo horário. Você pode editar a seleção ou confirmar o bloco.')]:[];
   show('Conferir '+batchCount(n),brief,period,total,...note,rows,status,actions);
  };
  return async(body,labels)=>{
   const revision=epoch;
   writing=true;lock(true);feedback.textContent='Conferindo o bloco...';
   try{
    const previa=await api('/api/pc04/contratacoes/bloco/previa',body);
    if(revision!==epoch)return;
    const current=JSON.stringify(body);
    if(current!==lastForm){lastForm=current;lastId=crypto.randomUUID();}
    feedback.textContent='';showPreview(body,previa,labels);
   }catch(err){if(revision===epoch)feedback.textContent=unavailable(err);}
   finally{if(revision===epoch){writing=false;lock(false);}}
  };
 }
 function creation(){
  const block=form('Nova contratação'),f=block.form,deposito=field(f,'depositoId','Depósito','select');
  const hasContext=catalog.contratacaoContexto===true;
  const search=field(f,'prestadorBusca','Prestador','search'),type=field(f,'tipoServicoId','Tipo de atividade','select'),manager=field(f,'gestorId','Gestor responsável','select');
  const provider=make('input');provider.type='hidden';provider.id='pc04_prestadorId';provider.name='prestadorId';f.append(provider);
  const label=search.parentElement,wrap=make('div'),list=make('div');wrap.className='pc04-provider';label.className='pc04-provider-field';label.htmlFor=search.id;search.remove();label.append(wrap);wrap.append(icon('search'),search,list);
  search.placeholder='Pesquisar por nome ou CPF';search.autocomplete='off';search.setAttribute('role','combobox');search.setAttribute('aria-autocomplete','list');search.setAttribute('aria-expanded','false');search.setAttribute('aria-controls','pc04ProviderOptions');
  list.id='pc04ProviderOptions';list.className='pc04-provider-options';list.setAttribute('role','listbox');list.setAttribute('aria-label','Prestadores encontrados');list.hidden=true;let matches=[],active=-1;
  const hide=()=>{list.hidden=true;search.setAttribute('aria-expanded','false');search.removeAttribute('aria-activedescendant');active=-1;};
  const select=p=>{provider.value=String(p.PrestadorId);search.value=p.Nome;search.setCustomValidity('');hide();search.focus();};
  const highlight=()=>{const opts=list.querySelectorAll('[role=option]');opts.forEach((o,i)=>o.setAttribute('aria-selected',String(i===active)));if(opts[active]){search.setAttribute('aria-activedescendant',opts[active].id);opts[active].scrollIntoView({block:'nearest'});}else search.removeAttribute('aria-activedescendant');};
  options(deposito,hasContext?catalog.depositos.map(row=>({...row,Nome:[row.Nome,row.CentroCusto].filter(Boolean).join(' · ')})):catalog.depositos,'DepositoId','Nome');
  options(type,catalog.tipos,'TipoServicoId','Nome');
  const update=()=>{matches=matchingProviders(providersFor(deposito.value),search.value);list.replaceChildren();active=-1;search.removeAttribute('aria-activedescendant');for(const [i,p]of matches.entries()){const option=button('',()=>select(p));option.id='pc04ProviderOption'+i;option.tabIndex=-1;option.setAttribute('role','option');option.setAttribute('aria-selected','false');option.append(make('span',p.Nome),make('small',p.CPF));option.addEventListener('pointerdown',e=>e.preventDefault());list.append(option);}if(!matches.length)list.append(make('p','Nenhum prestador encontrado.'));list.hidden=false;search.setAttribute('aria-expanded','true');};
  search.addEventListener('input',()=>{provider.value='';search.setCustomValidity('Selecione um prestador da lista.');update();});search.addEventListener('focus',update);search.addEventListener('blur',hide);
  search.addEventListener('keydown',e=>{if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();hide();}else if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(list.hidden)update();active=matches.length?(active<0?(e.key==='ArrowDown'?0:matches.length-1):(active+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length):-1;highlight();}else if(e.key==='Enter'&&!list.hidden){e.preventDefault();if(matches[active])select(matches[active]);}else if(e.key==='Tab')hide();});
  const managers=()=>{const allowed=(catalog.gestores||[]).filter(g=>String(g.DepositoId)===deposito.value);options(manager,allowed,'UsuarioId','Nome');const gestor=account&&!['ADMIN','COORDENADOR'].some(role=>account.perfil===role||account.funcoes?.includes(role))&&(account.perfil==='GESTOR'||account.funcoes?.includes('GESTOR'));manager.dataset.unavailable=String(!!gestor);manager.disabled=!!gestor;if(gestor&&allowed.some(g=>String(g.UsuarioId)===String(account.id)))manager.value=String(account.id);};
  deposito.addEventListener('change',()=>{search.value='';provider.value='';search.setCustomValidity('Selecione um prestador da lista.');hide();managers();});
  if(catalog.depositos.length)deposito.value=String(catalog.depositos[0].DepositoId);
  managers();
  const entry=field(f,'inicioPrevisto','Entrada prevista','datetime-local'),exit=field(f,'fimPrevisto','Saída prevista','datetime-local');
  plannedPeriod(entry,exit);
  const amount=field(f,'valor','Valor combinado (R$)');amount.inputMode='decimal';amount.maxLength=19;
  const observacao=hasContext?field(f,'observacao','Motivo da contratação','textarea',false):null;
  if(observacao){
   manager.parentElement.after(amount.parentElement);
   observacao.parentElement.className='pc04-create-observacao';
   observacao.rows=3;
  }
  comparison(f,amount,()=>({depositoId:deposito.value,tipoServicoId:type.value,dataServico:f.elements.inicioPrevisto.value.slice(0,10)}),[deposito,type,f.elements.inicioPrevisto]);
  const retroactive=retroactiveFields(f,entry.dateInput);
  const feedback=make('p');feedback.id='pc04CreateMessage';feedback.role='status';feedback.setAttribute('aria-live','polite');feedback.tabIndex=-1;
  const submit=button('Criar contratação');submit.type='submit';const actions=make('div');actions.className='pc04-create-actions';actions.append(button('Cancelar',()=>closeDialog()),submit);f.append(feedback,actions);
  const picker=catalog.limitePrestadoresPorBloco?batchPicker(deposito,catalog.limitePrestadoresPorBloco):null;
  let batch=false,review;
  if(picker){
   const mode=make('fieldset');mode.className='pc04-create-mode';mode.append(make('legend','Modo de criação'));
   const controls=make('div');mode.append(controls);
   for(const [value,caption] of [['individual','Individual'],['bloco','Em bloco']]){
    const radio=make('input'),option=make('label');
    radio.type='radio';radio.name='modo';radio.value=value;radio.checked=value==='individual';
    option.append(radio,make('span',caption));controls.append(option);
    radio.addEventListener('change',()=>{
     batch=radio.value==='bloco';label.hidden=batch;search.dataset.unavailable=String(batch);search.disabled=batch;
     picker.group.hidden=!batch;feedback.textContent='';
     amount.parentElement.firstChild.textContent=batch?'Valor por prestador (R$)':'Valor combinado (R$)';
     submit.textContent=batch?'Conferir bloco':'Criar contratação';
     if(batch)picker.render();
    });
   }
   f.prepend(mode);exit.dateInput.closest('.pc04-datetime-field').after(picker.group);
   review=batchReview(block.section,f,feedback,deposito);
  }
  f.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const reason=retroactive();if(!reason)return;let value;try{value=money(amount.value);}catch(err){feedback.textContent=message.textContent=err.message;return;}
   const note=observacao?.value.trim();
   const body={depositoId:deposito.value,tipoServicoId:type.value,gestorId:manager.value,inicioPrevisto:entry.value,fimPrevisto:exit.value,valor:value,...(note?{observacao:note}:{}),...reason};
   if(batch){
    if(!picker.selected.size){feedback.textContent='Selecione pelo menos um prestador.';picker.search.focus();return;}
    if(!manager.value){feedback.textContent='Selecione um gestor responsável habilitado para este depósito.';feedback.focus();return;}
    const labels=[deposito.selectedOptions[0].textContent,type.selectedOptions[0].textContent,manager.selectedOptions[0].textContent];
    await review({...body,prestadorIds:[...picker.selected].sort()},labels);return;
   }
   feedback.textContent='Verificando autorização...';await write('/api/pc04/contratacoes',{...body,prestadorId:provider.value},'Contratação criada.');feedback.textContent=message.textContent;});
  return block.section;
 }
 const filterColumns=[['numero','Número','text'],['prestador','Prestador','text'],['centroCusto','Centro de Custo','text'],['gestor','Gestor responsável','text'],['dataServico','Data do serviço','period'],['valor','Valor (R$)','text']];
 const draftFilters=()=>Object.fromEntries(Object.entries(filterDraft).map(([key,value])=>[key,value.trim()]).filter(([key,value])=>value&&(key!=='periodoContagem'||value!==defaultCountPeriod)));
 function exportMenu(){const menu=make('details');menu.className='pc04-export';const summary=make('summary');summary.append(icon('download'),document.createTextNode('Exportar'));summary.setAttribute('aria-label','Exportar contratações');const options=make('div');options.className='pc04-export-options';options.append(button('Exportar em Excel',()=>exportContracts('xlsx',menu)),button('Exportar em PDF',()=>exportContracts('pdf',menu)));menu.append(summary,options);return menu;}
 async function exportContracts(format,menu){
  if(busy||!catalog||document.hidden||host?.hidden)return;
  clearTimeout(filterTimer);
  const draft=draftFilters();if([...new Set([...Object.keys(draft),...Object.keys(filters)])].some(key=>(draft[key]||'')!==(filters[key]||''))){message.textContent='Aplique os filtros alterados antes de exportar.';return;}
  const revision=epoch,currentAccount=account,label=format==='pdf'?'PDF':'Excel',mime=format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const active=()=>revision===epoch&&account===currentAccount&&!document.hidden&&!host?.hidden;
  const query=new URLSearchParams(filters);query.delete('periodoContagem');menu.open=false;lock(true);message.textContent='Preparando arquivo '+label+'...';
  try{
   const response=await(window.jettaProtectedFetch||fetch)('/api/pc04/contratacoes/exportar.'+format+(query.size?'?'+query:''),{credentials:'same-origin',cache:'no-store'});
   if(!active())return;
   if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.erro==='EXPORTACAO_PDF_OCUPADA'?'Já existe uma exportação PDF em andamento. Tente novamente em instantes.':errors[data.erro]||'Não foi possível exportar. Tente novamente em instantes.');}
   if(response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==mime)throw Error('O servidor não retornou um arquivo '+label+' válido.');
   const blob=await response.blob();if(!active())return;
   const disposition=response.headers.get('content-disposition')||'',encoded=/filename\*=UTF-8''([^;]+)/i.exec(disposition),plain=/filename="([^"]+)"|filename=([^;]+)/i.exec(disposition);
   let name=plain?.[1]||plain?.[2]||'contratacoes.'+format;if(encoded){try{name=decodeURIComponent(encoded[1]);}catch{}}
   name=name.trim().replace(/[\\/\x00-\x1f]/g,'_');if(!name.toLowerCase().endsWith('.'+format))name='contratacoes.'+format;
   const url=URL.createObjectURL(blob),link=make('a');link.href=url;link.download=name;link.hidden=true;document.body.append(link);try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
   message.textContent='Arquivo '+label+' exportado.';
  }catch(err){if(active())message.textContent=err.message;}
  finally{if(revision===epoch&&account===currentAccount)lock(false);}
 }
 function scheduleFilters(delay){clearTimeout(filterTimer);const revision=epoch;filterTimer=setTimeout(()=>{if(revision!==epoch||!catalog||host?.hidden)return;if(JSON.stringify(draftFilters())!==JSON.stringify(filters))applyFilters();},delay);}
 async function applyFilters(clear=false){clearTimeout(filterTimer);if(busy)return;const focused=document.activeElement,focusKey=focused?.dataset.pc04Filter,start=focused?.selectionStart,end=focused?.selectionEnd;if(clear)filterDraft={};const draft=draftFilters();if(draft.inicio&&draft.fim&&draft.inicio>draft.fim){message.textContent=errors.PERIODO_FILTRO_INVALIDO;return;}filters=draft;filterDraft={...filters};const revision=epoch+1;await paginate(null);
  if(focused?.hasAttribute('data-pc04-search')&&revision===epoch&&!host?.hidden){const search=panel.querySelector('[data-pc04-search]');if(search){search.focus({preventScroll:true});if(typeof start==='number')search.setSelectionRange(start,end);}}
  if(focusKey&&revision===epoch&&!host?.hidden&&(document.activeElement===document.body||document.activeElement===focused)){const input=panel.querySelector('[data-pc04-filter="'+focusKey+'"]');if(input){input.focus({preventScroll:true});if(typeof start==='number')input.setSelectionRange(start,end);}}
 }
 function updateReleaseSelection(){
  const trigger=content.querySelector('#pc04ReleaseSelected');
  if(!trigger)return;
  const selected=releaseSelection.size;
  trigger.textContent='Liberar selecionadas para pagamento ('+selected+')';
  trigger.dataset.unavailable=String(!selected);
  trigger.disabled=busy||!selected;
  const selectAll=content.querySelector('#pc04ReleaseAll');
  const eligible=content.querySelectorAll('[data-pc04-release-select][data-unavailable="false"]');
  for(const input of eligible)input.checked=releaseSelection.has(input.dataset.pc04ReleaseSelect);
  selectAll.checked=eligible.length>0&&selected===eligible.length;
  selectAll.indeterminate=selected>0&&selected<eligible.length;
  selectAll.dataset.unavailable=String(!eligible.length);
  selectAll.disabled=busy||!eligible.length;
 }
 function clearReleaseSelection(){
  releaseSelection.clear();
  updateReleaseSelection();
 }
 const awaitingReleaseTime=row=>row.PrazoMinimoCumprido!==undefined&&Number(row.PrazoMinimoCumprido)===0;
 const missingTime=row=>!row.EntradaReal||!row.SaidaReal;
 const canReleaseWithoutTime=(row,permissions)=>permissions?.pontoAposLiberacao===true&&Number(row.PreLiberada)===1;
 const canCompleteReleasedTime=row=>row.Status==='LIBERADA'&&Number(row.VersaoLiberacaoSemPonto)>0&&missingTime(row);
 const releaseEligible=(row,permissions)=>row.Status==='ABERTA'&&(!missingTime(row)||canReleaseWithoutTime(row,permissions))&&!row.HorarioPendenteId&&!row.PagoEmUtc&&Number(row.LiberacaoBloqueada||0)===0&&(permissions?.podeLiberarAntesDoPrazo===true||!awaitingReleaseTime(row));
 function pointSection(data){
  const r=data.registro,divergences=data.divergenciasPonto||[];
  if(!divergences.length||r.Status==='CANCELADA')return null;
  const justification=data.justificativa?.texto;
  const pending=!justification&&divergences.some(point=>!point.justificada),section=make('section'),notice=make('div'),cards=make('div');
  section.className='pc04-card pc04-point';
  notice.className='pc04-point-notice';
  notice.dataset.pending=String(pending);
  notice.append(make('h3',pending?'Batidas fora do horário':'Divergências de ponto justificadas'));
  if(justification){
   const note=make('p',justification);note.className='pc04-point-reason';notice.append(note);
  }else if(pending)notice.append(make('p','Você pode registrar o motivo aqui ou em Observações na tabela.'));
  else notice.append(make('p','As justificativas estão no histórico da contratação.'));
  if(data.podeLiberar===true&&releaseEligible(r,data))notice.append(button('Ir para liberação',()=>selectTab('resumo',true)));
  section.append(notice,cards);cards.className='pc04-point-cards';
  const when=value=>displayDate(value.slice(0,10)).slice(0,5)+' às '+value.slice(11,value.endsWith(':00')?16:19);
  for(const point of divergences){
   const label=pointLabel(point.batida),card=make('article');card.className='pc04-point-card';
   const seconds=Math.abs(point.desvioSegundos),minutes=Math.floor(seconds/60),remainder=seconds%60;
   const gap=`${minutes} min${remainder?' '+remainder+' s':''} ${point.desvioSegundos<0?'antes':'depois'} do previsto`;
   card.append(make('h4',label),make('p','Prevista para '+when(point.previsto)+' · Registrada em '+when(point.real)),make('strong',gap));
   if(point.justificada){
    card.append(make('p','Justificada'));
    if(point.motivo){const note=make('p',point.motivo);note.className='pc04-point-reason';card.append(note);}
   }else if(!justification&&data.podeOperar===true){
    const form=make('form'),fieldId='ponto'+point.batida,textarea=field(form,fieldId,'Justificativa da '+label.toLowerCase(),'textarea');
    textarea.rows=2;textarea.addEventListener('input',()=>textarea.setCustomValidity(''));
    const save=button('Salvar justificativa');save.type='submit';save.className='pc04-primary';form.append(save);card.append(form);
    form.addEventListener('submit',async e=>{
     e.preventDefault();if(busy)return;
     const motivo=textarea.value.trim();
     if(!motivo){textarea.setCustomValidity('Informe a justificativa da batida.');textarea.reportValidity();return;}
     const drafts=[...section.querySelectorAll('textarea')].map(input=>[input.id,input.value]);
     await writeAction('justificar-ponto',{batida:point.batida,motivo},'Justificativa registrada.');
     const updated=detail.querySelector('.pc04-point');
     if(!updated||updated===section||activeTab!=='horarios'||record?.ContratacaoId!==r.ContratacaoId)return;
     for(const [id,value] of drafts){const input=updated.querySelector('#'+id);if(input)input.value=value;}
     const next=updated.querySelector('textarea, .pc04-point-notice button')||dialogTabs.querySelector('#pc04Tab_horarios');
     next?.focus({preventScroll:true});
    });
   }
   cards.append(card);
  }
  return section;
 }
 const releaseDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
 function earlyReleaseSection(data){
  const current=data.liberacaoAntecipada;
  const section=make('section');section.className='pc04-card';
  section.append(make('h3','Liberação antecipada'));
  if(current?.Status==='PENDENTE'){
   section.append(make('p','Aguardando análise de Diretor ou Admin.'),make('p',current.Motivo));
   if(data.podeDecidirAntecipacao){
    const action='liberacao-antecipada/'+encodeURIComponent(current.SolicitacaoId)+'/decidir';
    section.append(button('Aprovar e liberar para pagamento',()=>writeAction(action,{aprovar:true},'Solicitação aprovada e contratação liberada.')),
     button('Recusar solicitação',()=>writeAction(action,{aprovar:false},'Solicitação de liberação antecipada recusada.')));
   }
  }else{
   if(current?.Status==='NEGADA')section.append(make('p','Solicitação anterior recusada.'));
   if(data.podeSolicitarAntecipacao){
    const request=make('form'),reason=field(request,'motivoLiberacao','Justificativa','textarea');reason.maxLength=800;
    const submit=button('Solicitar liberação antecipada');submit.type='submit';request.append(submit);
    request.addEventListener('submit',event=>{event.preventDefault();writeAction('solicitar-liberacao-antecipada',{motivo:reason.value.trim()},'Solicitação enviada para Diretor e Admin.');});
    section.append(request);
   }
  }
  return section.children.length>1?section:null;
 }
 function releaseCheckbox(row){
  const input=make('input');
  const eligible=releaseEligible(row,catalog);
  const id=String(row.ContratacaoId);
  input.type='checkbox';
  input.id='pc04ReleaseContract'+id;
  input.dataset.pc04ReleaseSelect=id;
  input.dataset.unavailable=String(!eligible);
  input.disabled=busy||!eligible;
  input.setAttribute('aria-label','Selecionar contratação '+row.Numero+' de '+row.Prestador);
  if(!eligible)input.title=awaitingReleaseTime(row)&&!catalog.podeLiberarAntesDoPrazo?errors.PRAZO_MINIMO_LIBERACAO:'A liberação exige contratação aberta, entrada e saída registradas e horários sem aprovação pendente.';
  input.addEventListener('change',()=>{
   if(input.checked)releaseSelection.set(id,row);
   else releaseSelection.delete(id);
   updateReleaseSelection();
  });
  return input;
 }
 function releaseAllCheckbox(rows){
  const input=make('input');
  input.type='checkbox';
  input.id='pc04ReleaseAll';
  input.title='Selecionar todas as contratações elegíveis da página';
  input.setAttribute('aria-label',input.title);
  input.addEventListener('change',()=>{
   releaseSelection.clear();
   if(input.checked)for(const row of rows.filter(row=>releaseEligible(row,catalog)))releaseSelection.set(String(row.ContratacaoId),row);
   updateReleaseSelection();
  });
  return input;
 }
 function closeRelease(force=false){
  if(releaseRequest&&!force)return;
  releaseRequest?.abort();
  releaseRequest=undefined;
  if(releaseDialog.open)releaseDialog.close();
  releaseDialog.replaceChildren();
  if(!force)(content.querySelector('#pc04ReleaseSelected:not(:disabled)')||content.querySelector('.pc04-refresh'))?.focus({preventScroll:true});
 }
 releaseDialog.addEventListener('cancel',event=>{event.preventDefault();closeRelease();});
 const releaseCents=value=>BigInt(money(String(value)).replace('.',''));
 const formatCents=cents=>'R$ '+(cents/100n).toLocaleString('pt-BR')+','+String(cents%100n).padStart(2,'0');
 const releaseTime=value=>value?displayDate(value.slice(0,10))+' '+value.slice(11,16):'Pendente';
 const releaseIdentity=row=>'#'+row.Numero+' · '+row.Prestador;
 function releaseTable(headers,values){
  const wrap=make('div'),table=make('table'),head=table.createTHead().insertRow(),body=table.createTBody();
  wrap.className='pc04-release-table';
  wrap.tabIndex=0;
  wrap.setAttribute('role','region');
  wrap.setAttribute('aria-label','Contratações do lote');
  for(const label of headers){const cell=make('th',label);cell.scope='col';head.append(cell);}
  for(const valuesRow of values){
   const row=body.insertRow();
   const name=make('th',valuesRow[0]);
   name.scope='row';
   row.append(name);
   for(const value of valuesRow.slice(1))row.insertCell().textContent=value;
  }
  wrap.append(table);
  return wrap;
 }
 function previewRelease(){
  if(busy||!releaseSelection.size||catalog?.podeLiberar!==true||host?.hidden)return;
  if(JSON.stringify(draftFilters())!==JSON.stringify(filters)){
   message.textContent='Aplique os filtros alterados antes de conferir a liberação.';
   return;
  }
  message.textContent='';
  const rows=[...releaseSelection.values()];
  const header=make('header'),title=make('h2','Prévia da liberação');
  header.className='pc04-dialog-header';
  title.id='pc04ReleaseTitle';
  header.append(title);
  const body=make('div'),summary=make('div'),status=make('p');
  body.className='pc04-dialog-body';
  summary.className='pc04-release-total';
  const total=rows.reduce((sum,row)=>sum+releaseCents(row.Valor),0n);
  summary.append(make('span',rows.length===1?'1 contratação':rows.length+' contratações'),make('span','Total do lote'),make('strong',formatCents(total)));
  status.setAttribute('role','status');
  const releaseNote=rows.some(missingTime)?'Nas pré-liberadas com horários faltando, o ponto poderá ser completado após o pagamento. Valor e cancelamento ficam bloqueados.':'Após a liberação, horários, valor e cancelamento ficam bloqueados.';
  body.append(summary,releaseTable(['Contratação / prestador','Depósito','Entrada real','Saída real','Valor'],rows.map(row=>[
   releaseIdentity(row),row.Deposito,releaseTime(row.EntradaReal),releaseTime(row.SaidaReal),formatCents(releaseCents(row.Valor))
  ])),make('p',releaseNote),status);
  const footer=make('footer'),back=button('Voltar',()=>closeRelease()),confirm=button('Confirmar liberação',submit);
  footer.className='pc04-dialog-footer';
  confirm.className='pc04-primary';
  footer.append(back,confirm);
  releaseDialog.replaceChildren(header,body,footer);
  releaseDialog.showModal();
  back.focus();

  async function submit(){
   if(busy||!releaseDialog.open||host?.hidden)return;
   const controller=new AbortController(),revision=epoch;
   const active=()=>revision===epoch&&!controller.signal.aborted&&!host?.hidden;
   releaseRequest=controller;
   lock(true);
   status.textContent='Verificando autorização…';
   try{
    if(window.jettaEnsureRecentMfa)await window.jettaEnsureRecentMfa();
    if(!active())return;
    const outcomes=[];
    let released=0;
    for(const [index,row]of rows.entries()){
     status.textContent='Liberando '+(index+1)+' de '+rows.length+'…';
     try{
      await api('/api/pc04/contratacoes/'+encodeURIComponent(row.ContratacaoId)+'/conferir',{versao:Number(row.Versao)},controller.signal);
      if(!active())return;
      outcomes.push('Liberada');
      released++;
     }catch(err){
      if(!active())return;
      outcomes.push(err.status?err.message:'Resultado indisponível. Confira a consulta antes de tentar novamente.');
      if(!err.status||err.status===401||err.status===403)break;
     }
    }
    let refreshError;
    try{await list(revision);}catch(err){refreshError='Atualize a consulta. '+err.message;}
    if(!active())return;
    title.textContent='Resultado da liberação';
    status.textContent=released+' de '+rows.length+' contratações liberadas.';
    body.replaceChildren(status,releaseTable(['Contratação / prestador','Depósito','Resultado'],rows.map((row,index)=>[
     releaseIdentity(row),row.Deposito,outcomes[index]||'Não processada'
    ])));
    if(refreshError){body.append(make('p',refreshError));message.textContent=refreshError;}
    footer.replaceChildren(button('Fechar',()=>closeRelease()));
    if(released)window.dispatchEvent(new Event('jetta:notifications-refresh'));
   }catch(err){if(active())status.textContent=err.message;}
   finally{
    if(active()){
     releaseRequest=undefined;
     lock(false);
     footer.querySelector('button').focus();
    }
   }
  }
 }
 function listSchedule(date,start,end){
  if(!date)return ['—'];
  const interval=start||end?`${start?.slice(11,16)||'—'} – ${end?.slice(11,16)||'—'}`:'—';
  return [make('span',displayDate(date)),make('small',interval)];
 }
 function listRecordedSchedule(row,origin){
  function recordedTime(value,source,punch){
   if(origin==='TOKEN')return source==='TOKEN'?value:punch;
   // Older manual saves also marked the unchanged punch as manual.
   return source==='MANUAL'&&value!==punch?value:null;
  }
  const start=recordedTime(row.EntradaReal,row.EntradaOrigem,row.EntradaApontada);
  const end=recordedTime(row.SaidaReal,row.SaidaOrigem,row.SaidaApontada);
  return listSchedule((start||end)?.slice(0,10),start,end);
 }
 function observationCell(row){
  if(catalog?.podeOperar!==true||Number(row.NoEscopoOperacional??1)!==1)return row.Justificativa?.texto||'—';
  const editor=make('div'),form=make('form'),input=make('textarea');
  form.className='pc04-observation-form';
  input.rows=2;
  input.maxLength=800;
  input.setAttribute('aria-label','Justificativa da contratação '+row.Numero);
  const edit=button('',()=>{
   input.value=row.Justificativa?.texto||'';
   edit.hidden=true;
   form.hidden=false;
   input.focus();
  });
  edit.className='pc04-observation-edit';
  const showObservation=()=>{
   const text=row.Justificativa?.texto;
   edit.textContent=text||'Adicionar';
   edit.dataset.empty=String(!text);
   edit.setAttribute('aria-label',(text?'Editar':'Adicionar')+' justificativa da contratação '+row.Numero);
   form.hidden=true;
   edit.hidden=false;
  };
  const cancel=button('Cancelar',()=>{showObservation();edit.focus();});
  const save=button('Salvar');
  save.type='submit';
  save.className='pc04-primary';
  const actions=make('div');actions.className='pc04-observation-actions';actions.append(save,cancel);
  form.append(input,actions);
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   const texto=input.value.trim();
   const url='/api/pc04/contratacoes/'+encodeURIComponent(row.ContratacaoId)+'/observacao';
   await write(url,{texto,observacaoId:row.Justificativa?.id},'Observação salva.',result=>{
    row.Justificativa=result;
    showObservation();
   });
   if(!edit.hidden)edit.focus({preventScroll:true});
  });
  showObservation();
  editor.append(edit,form);
  for(const {tipo,motivo} of row.Observacoes||[]){
   const manual=tipo==='HORARIOS'||tipo==='HORARIO_APROV';
   if(!motivo?.trim()||(!manual&&tipo!=='HORARIO_SOL'))continue;
   const reason=make('p');reason.className='pc04-observation-reason';
   const label=make('strong',manual?'Ponto manual':'Ponto manual pendente');
   reason.append(label,motivo);
   editor.append(reason);
  }
  return editor;
 }
 function table(rows,canRelease){
  tableSizeObserver.disconnect();const wrap=make('div');wrap.className='pc04-table';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Lista de contratações');const t=make('table'),head=t.createTHead().insertRow();t.className='pc04-contracts-table';
  if(canRelease){
   const th=make('th');th.scope='col';th.className='pc04-release-select';th.setAttribute('aria-label','Selecionar para liberação');
   const label=make('label','Selecionar elegíveis');label.htmlFor='pc04ReleaseAll';label.className='pc04-cell-label';
   th.append(releaseAllCheckbox(rows),label);head.append(th);
  }
  const columns=[['prestador','Prestador'],['total-prestador','Total de contratações'],['problemas-ponto','Problemas no ponto'],['servico','Previsto'],['horario','Trabalhado'],['horario-manual','Manual'],['valor','Valor'],['observacoes','Observações'],['situacao','Situação'],['acoes','Ações']];
  const columnNames=Object.fromEntries(columns);
  for(const [key,title] of columns){
   const th=make('th',title);th.scope='col';th.dataset.column=key;head.append(th);
   if(key==='total-prestador')th.title='Histórico em depósitos autorizados, por data do serviço. Contratações canceladas ficam fora do total.';
   if(key==='problemas-ponto')th.title='Contratações no mesmo período com entrada ou saída por token mais de 30 minutos fora do previsto. Cada contratação conta uma vez.';
  }
  const body=t.createTBody();for(const r of rows){const tr=body.insertRow();tr.dataset.contract=r.ContratacaoId;
   const checkbox=canRelease?releaseCheckbox(r):null;
   if(checkbox){const selection=tr.insertCell();selection.className='pc04-release-select';selection.append(checkbox);}
   const cell=(key,...children)=>{
    const td=tr.insertCell();td.dataset.column=key;
    if(key!=='prestador'&&key!=='acoes'){
     const label=make('span',columnNames[key]);label.className='pc04-cell-label';label.setAttribute('aria-hidden','true');td.append(label);
    }
    td.append(...children);return td;
   };
   const selectable=checkbox?.dataset.unavailable==='false';
   const name=selectable?make('label',r.Prestador||'—'):button(r.Prestador||'—',()=>open(r.ContratacaoId));
   if(selectable)name.htmlFor=checkbox.id;
   name.className='pc04-person';
   const flag=providerCommentFlag(r),identity=make('div');identity.className='pc04-provider-name';identity.append(name);if(flag)identity.append(flag);
   cell('prestador',identity,make('small','#'+r.Numero+(r.Tipo?' · '+r.Tipo:'')));
   cell('total-prestador',String(r.TotalContratacoesPrestador??'—'));
   cell('problemas-ponto',String(r.TotalContratacoesComProblemaPonto??'—'));
   cell('servico',...listSchedule(r.DataServico,r.InicioPrevisto,r.FimPrevisto));
   const [workedDate,...workedTimes]=listRecordedSchedule(r,'TOKEN');
   if(typeof workedDate!=='string'&&Number(r.PontoForaHorario)===1){
    const alert=make('span');
    alert.className='pc04-point-alert';
    alert.setAttribute('role','img');
    alert.title='Batida com diferença superior a 30 minutos';
    alert.setAttribute('aria-label',alert.title);
    alert.append(icon('warning'));
    workedDate.className='pc04-work-date';
    workedDate.append(alert);
   }
   cell('horario',workedDate,...workedTimes);
   cell('horario-manual',...listRecordedSchedule(r,'MANUAL'));
   cell('valor','R$ '+displayMoney(r.Valor));
   const observation=cell('observacoes',observationCell(r));
   observation.addEventListener('click',event=>{
    if(event.target===observation)observation.querySelector('.pc04-observation-edit:not([hidden]):not(:disabled)')?.click();
   });
   const status=cell('situacao',statusBadges(situation(r)));
   if(canCompleteReleasedTime(r))status.append(make('small','Ponto pendente'));
   const edit=button('',()=>open(r.ContratacaoId));edit.className='pc04-edit';const inScope=r.NoEscopoOperacional===undefined||Number(r.NoEscopoOperacional)===1;edit.setAttribute('aria-label',inScope?'Editar':'Abrir contratação');edit.title=(inScope?'Editar contratação ':'Abrir contratação ')+r.Numero;edit.append(icon('arrow'));
   const actions=make('div');actions.className='pc04-row-actions';actions.append(edit);cell('acoes',actions);
   const pending=exclusionRequests.find(e=>String(e.ContratacaoId)===String(r.ContratacaoId)),ex=button(pending?(canExclude?'Analisar e excluir':'Exclusão solicitada'):canExclude?'Excluir':'Solicitar exclusão',()=>openExclusion(r,pending));ex.className=canExclude?'pc04-exclusion-danger':'pc04-exclusion-request';ex.dataset.unavailable=String(!!pending&&!canExclude);ex.disabled=!!pending&&!canExclude;if(inScope)actions.append(ex);if(pending)status.append(make('small','Solicitação de exclusão pendente'));}
  if(!rows.length){const cell=body.insertRow().insertCell();cell.colSpan=head.cells.length;cell.className='pc04-empty';cell.textContent=Object.keys(filters).length?'Nenhuma contratação encontrada para os filtros informados.':'Nenhuma contratação neste acesso.';}
  wrap.append(t);tableSizeObserver.observe(t);return wrap;
 }
 async function list(revision){
  clearReleaseSelection();
  const query=new URLSearchParams(filters);
  query.set('painel','1');
  query.set('periodoContagem',filters.periodoContagem??defaultCountPeriod);
  if(pageCursor)query.set('antes',pageCursor);const data=await api('/api/pc04/contratacoes?'+query);const exclusions=await api('/api/pc04/exclusoes-pendentes');if(revision!==epoch)return;exclusionRequests=exclusions.registros||[];canExclude=exclusions.podeExcluir===true;canRejectExclusion=exclusions.podeRecusar===true;let queue=null;if(catalog.podeAprovarHorarios===true)queue=await api('/api/pc04/horarios-pendentes');if(revision!==epoch)return;content.replaceChildren();if(canExclude&&exclusionRequests.length)content.append(exclusionQueue());if(queue?.registros?.length)content.append(approvalQueue(queue.registros));if(!catalog.podeOperar)content.append(make('p','Consulta financeira: somente contratações liberadas.'));
  const canRelease=catalog.podeLiberar===true&&data.podeLiberar===true;
  const globalReady=catalog.supervisaoGlobal&&filters.situacao?.split(',').includes(readyForRelease);
  const toolbar=make('div');toolbar.className='pc04-toolbar';const actions=make('div');actions.className='pc04-filter-actions';if(!globalReady)actions.append(exportMenu());if(canRelease){const release=button('',previewRelease);release.id='pc04ReleaseSelected';actions.append(release);}if(catalog.podeOperar){const create=button('Nova contratação',createDialog);create.prepend(icon('plus'));create.className='pc04-primary';actions.append(create);}
  if(typeof data.valorTotal==='string'){
   const total=make('p');total.className='pc04-query-total';
   total.append(make('span','Total da consulta'),make('strong',formatCents(BigInt(data.valorTotal.replace('.','')))));
   toolbar.append(total);
  }
  toolbar.append(actions);content.append(toolbar);
  const rows=data.registros||[],counts=make('div');counts.className='pc04-page-counts';
  for(const [key,,label]of availableStatuses()){
   const count=button('',()=>{filterDraft.situacao=filters.situacao===key?'':key;applyFilters();});
   count.setAttribute('aria-pressed',String(filters.situacao===key));
   const dot=make('span');dot.className='pc04-dot '+key.toLowerCase();
   const total=key==='CANCELADA'?(data.totalCanceladas??0):rows.filter(r=>situation(r)===key||key===readyForRelease&&Number(r.ProntaParaLiberar)===1).length;
   if(key==='CANCELADA')count.title='Total de canceladas na consulta';
   count.append(dot,make('b',total),document.createTextNode(label));counts.append(count);
  }
  content.append(counts);
  const surface=make('div');surface.className='pc04-list-surface';surface.append(filtersBar(),table(rows,canRelease));const pages=make('div');pages.className='pc04-pagination';pages.append(make('span',rows.length+' contratações nesta página'));if(pageCursor)pages.append(button('Primeira página',()=>paginate(null)));if(data.proximaPagina)pages.append(button('Próxima página',()=>paginate(String(data.proximaPagina))));const refresh=button('Atualizar consulta',()=>load());refresh.className='pc04-refresh';pages.append(refresh);surface.append(pages);content.append(surface);
  updateReleaseSelection();
 }
 async function load(){const restore=detailRoute();if(dialog.open)closeDialog(true,true);closeRelease(true);clearReleaseSelection();clearTimeout(filterTimer);filterDraft={...filters};pc05=false;const revision=++epoch;pageCursor=null;record=null;detail.replaceChildren();content.replaceChildren();message.textContent='Consultando contratações...';lock(true);try{const c=await api('/api/pc04/catalogo');if(revision!==epoch)return;catalog=c;try{pc05=(await api('/api/pc05/status')).pc05===true;}catch{pc05=false;}if(revision!==epoch)return;await list(revision);if(revision===epoch)message.textContent='';}catch(err){if(revision===epoch)message.textContent=err.message;}finally{if(revision===epoch){writing=false;lock(false);}}if(restore&&revision===epoch&&catalog&&host&&!host.hidden)await open(restore.id,restore.tab);}
 async function paginate(cursor){clearTimeout(filterTimer);if(busy||!catalog)return;const revision=++epoch;pageCursor=cursor;record=null;detail.replaceChildren();lock(true);message.textContent='Consultando contratações...';try{await list(revision);if(revision===epoch)message.textContent='Página atualizada.';}catch(err){if(revision===epoch)message.textContent=err.message;}finally{if(revision===epoch){writing=false;lock(false);}}}
 async function open(id,tab='resumo'){if(busy)return;clearTimeout(filterTimer);activeTab=Object.hasOwn(tabLabels,tab)?tab:'resumo';saveDetailRoute(id,activeTab);record=null;detail.replaceChildren();const revision=++epoch;openDialog('Carregando contratação…');dialogTabs.hidden=true;message.textContent='Consultando contratação...';lock(true);try{const data=await api('/api/pc04/contratacoes/'+encodeURIComponent(id));if(revision!==epoch)return;renderDetail(data);message.textContent='';}catch(err){if(revision===epoch){closeDialog(true);message.textContent=err.message;}}finally{if(revision===epoch){writing=false;lock(false);}}}
 function renderDetail(data){record=data.registro;const r=record;detail.replaceChildren();detail.append(make('h3','Contratação '+r.Numero));const summary=make('dl');summary.className='pc04-summary';for(const [label,value]of [['Prestador',r.Prestador],['Depósito',r.Deposito],['Atividade',r.Tipo],['Situação',situation(r)],['Data do serviço',displayDate(r.DataServico)],['Previsto',displayTime(r.InicioPrevisto)+' → '+displayTime(r.FimPrevisto)],['Real',displayTime(r.EntradaReal)+' → '+displayTime(r.SaidaReal)],['Valor combinado (R$)',displayMoney(r.Valor)],['Valor liberado (R$)',displayMoney(r.ValorLiberado)],['Gestor responsável',r.GestorResponsavel||r.GestorResponsavelId||'—'],['Criador',r.CriadoPor],['Conferente',r.ConferidoPor??'—'],['Liberação',displayTime(r.LiberadoEmUtc)]]){const dd=make('dd');if(label==='Situação')dd.append(statusBadges(value));else dd.textContent=String(value??'—');summary.append(make('dt',label),dd);}detail.append(summary);
  const released=r.Status==='LIBERADA'||r.LiberacaoBloqueada===true||Number(r.LiberacaoBloqueada)===1||!!r.PagoEmUtc;
  const pending=!!r.HorarioPendenteId||(data.solicitacoesHorarios||[]).some(s=>s.Status==='PENDENTE');
  const completarPonto=canCompleteReleasedTime(r),horariosBloqueados=released&&!completarPonto;
  approvalDetails(data,horariosBloqueados);const points=pointSection(data);
  if(released){const note=make('p',completarPonto?'Os horários faltantes podem ser completados após o pagamento. Valor e cancelamento estão bloqueados.':'Contratação já liberada para pagamento. Horários, revisão do valor e cancelamento estão bloqueados.');note.className='pc04-lock-notice';detail.append(note);}
  if(data.podePreLiberar===true&&r.Status==='ABERTA'&&!released){
   const estimated=situation(r)==='PRE_LIBERADA';
   const forecast=make('section');forecast.className='pc04-next-step';
   const save=estimated
    ?button('Retirar pré-liberação',()=>writeAction('retirar-pre-liberacao',{},'Pré-liberação retirada da previsão do Financeiro.'))
    :button('Pré-liberar',()=>writeAction('pre-liberar',{},'Contratação pré-liberada. Valor incluído na previsão do Financeiro.'));
   forecast.append(make('h3','Previsão para o Financeiro'),make('p',estimated?'O valor combinado já aparece na previsão do Financeiro.':'Inclua o valor combinado na previsão do Financeiro antes da liberação para pagamento.'),save);
   detail.append(forecast);
  }
  if(data.podeOperar===true&&r.Status!=='CANCELADA'){
   {
    const block=form('Horários previstos'),f=block.form,entry=field(f,'editarInicioPrevisto','Entrada prevista','datetime-local'),exit=field(f,'editarFimPrevisto','Saída prevista','datetime-local');
    entry.value=r.InicioPrevisto?String(r.InicioPrevisto).slice(0,16):'';exit.value=r.FimPrevisto?String(r.FimPrevisto).slice(0,16):'';
    plannedPeriod(entry,exit);
    const retroactive=retroactiveFields(f,entry.dateInput,r.DataServico);
    const save=button('Salvar horários previstos');save.type='submit';f.append(save);
    f.addEventListener('submit',e=>{
     e.preventDefault();if(released||pending)return;
     const reason=retroactive();if(!reason)return;
     writeAction('previstos',{inicioPrevisto:entry.value,fimPrevisto:exit.value,...reason},'Horários previstos atualizados.');
    });
    if(released||pending)disableSection(block.section);detail.append(block.section);if(points)detail.append(points);
   }

   if(pc05&&data.pc05===true){const block=make('section');block.className='pc04-card';block.append(make('h3','Código de entrada e saída'),make('p','O prestador usa os quatro primeiros dígitos do CPF no tablet para registrar a entrada ou a saída. O código é sempre o mesmo e não precisa ser gerado.'));const code=make('input');code.type='text';code.readOnly=true;code.value=data.codigoRegistro||'';code.setAttribute('aria-label','Código para entrada e saída');code.className='pc05-fixed-code';block.append(code);if(!data.codigoRegistro)block.append(make('p','Confira o CPF no cadastro do prestador.'));const rows=make('div');rows.className='pc04-token-rows';for(const [title,value,note]of [['Entrada',r.EntradaReal,'Aguardando registro de entrada'],['Saída',r.SaidaReal,'Aguardando registro de saída']]){const line=make('div'),description=make('div');description.append(make('h4',title),make('p',value?'Registrada às '+String(value).slice(11,16):note));line.append(description);rows.append(line);}block.append(rows);if(pending)block.append(make('p','O registro no tablet aguarda a decisão da supervisão sobre os horários.'));detail.append(block);}
   {
    const time=form('Horários reais manuais'),f=time.form;
    const entry=field(f,'entradaReal','Entrada real','datetime-local');
    const requiresExit=!!(r.SaidaReal||(completarPonto&&r.EntradaReal));
    const exit=field(f,'saidaReal','Saída real','datetime-local',requiresExit);
    entry.value=r.EntradaReal;exit.value=r.SaidaReal;
    if(completarPonto){
     if(r.EntradaReal)entry.dateInput.readOnly=entry.timeInput.readOnly=true;
     if(r.SaidaReal)exit.dateInput.readOnly=exit.timeInput.readOnly=true;
    }
    exit.onChange(()=>{
     const {dateInput,timeInput}=exit;
     dateInput.required=requiresExit||!!timeInput.value;
     timeInput.required=requiresExit||!!dateInput.value;
     exit.sync();
    });
    if(!requiresExit&&!horariosBloqueados&&!pending){
     const hint=make('p',data.pc05&&data.codigoRegistro?'Deixe a saída em branco para o prestador bater o ponto.':'Deixe a saída em branco para registrar só a entrada.');
     hint.id='pc04_saidaReal_hint';
     exit.dateInput.setAttribute('aria-describedby',hint.id);exit.timeInput.setAttribute('aria-describedby',hint.id);
     f.append(hint);
    }
    const reason=field(f,'motivoHorario','Motivo dos horários manuais','textarea');
    const save=button('Salvar horários manuais');save.type='submit';f.append(save);
    if(!horariosBloqueados&&!pending)time.section.append(make('p',(data.podeRegistrarHorariosDireto??(data.podeAprovarHorarios===true&&[account?.perfil,...(account?.funcoes||[])].some(role=>['ADMIN','COORDENADOR'].includes(role))))?'Os horários serão registrados diretamente, sem necessidade de aprovação.':'Os horários enviados serão analisados pela supervisão antes de valerem.'));
    f.addEventListener('submit',e=>{
     e.preventDefault();if(horariosBloqueados||pending)return;
     const saidaReal=exit.value||null;
     writeAction('horarios',{entradaReal:entry.value,saidaReal,motivo:reason.value.trim()},result=>{
      if(result.HorarioSolicitado)return saidaReal?'Horários enviados para aprovação da supervisão.':'Entrada enviada para aprovação da supervisão.';
      return saidaReal?'Horários manuais registrados.':'Entrada manual registrada. Saída pendente.';
     });
    });
    if(horariosBloqueados||pending)disableSection(time.section);detail.append(time.section);
   }
   const revise=form('Revisão do valor'),rv=field(revise.form,'novoValor','Novo valor (R$)'),rr=field(revise.form,'motivoRevisao','Motivo da revisão','textarea');rv.inputMode='decimal';rv.maxLength=19;rv.value=displayMoney(r.Valor);if(!released)comparison(revise.form,rv,()=>({depositoId:String(r.DepositoId),tipoServicoId:String(r.TipoServicoId),dataServico:r.DataServico,contratacaoId:String(r.ContratacaoId)}));const rb=button('Revisar valor');rb.type='submit';revise.form.append(rb);revise.form.addEventListener('submit',e=>{e.preventDefault();if(released)return;let value;try{value=money(rv.value);}catch(err){message.textContent=err.message;return;}writeAction('revisar',{valor:value,motivo:rr.value.trim()},'Valor revisado.');});if(released)disableSection(revise.section);detail.append(revise.section);
   const cancel=form('Cancelamento da contratação'),cr=field(cancel.form,'motivoCancelamento','Motivo do cancelamento','textarea'),cb=button('Cancelar contratação');cb.type='submit';cb.className='pc04-danger';cancel.form.append(cb);cancel.form.addEventListener('submit',e=>{e.preventDefault();if(released)return;writeAction('cancelar',{motivo:cr.value.trim()},'Contratação cancelada. Histórico preservado.');});if(released)disableSection(cancel.section);detail.append(cancel.section);
  }
  if(data.podeLiberar===true&&r.Status!=='CANCELADA'){
   const waiting=awaitingReleaseTime(r);
   const deciding=waiting&&data.podeDecidirAntecipacao===true&&data.liberacaoAntecipada?.Status==='PENDENTE';
   if(!deciding){
    const confirm=button('Conferir e liberar para pagamento',()=>{if(!releaseEligible(r,data)||pending)return;writeAction('conferir',{},'Contratação conferida e liberada.');});
    confirm.dataset.unavailable=String(released||pending||!releaseEligible(r,data));confirm.disabled=confirm.dataset.unavailable==='true';
    const deadline=new Date(r.LiberacaoDisponivelEmUtc);
    const note=r.LiberacaoDisponivelEmUtc&&!Number.isNaN(deadline.getTime())?`Liberação normal a partir de ${releaseDate.format(deadline)} (horário de Brasília).`:errors.PRAZO_MINIMO_LIBERACAO;
    detail.append(confirm);
    if(!released){
     const warning=canReleaseWithoutTime(r,data)&&missingTime(r)?'Os horários faltantes poderão ser completados após o pagamento. Valor e cancelamento ficam bloqueados.':'Após conferir e liberar, horários, valor e cancelamento ficam bloqueados.';
     detail.append(make('p',pending?'A liberação aguarda a decisão da supervisão sobre os horários.':waiting&&!data.podeLiberarAntesDoPrazo?note:warning));
    }
   }
   if(waiting&&!released&&!pending&&(!missingTime(r)||canReleaseWithoutTime(r,data))){const exception=earlyReleaseSection(data);if(exception)detail.append(exception);}
  }
  if(data.podeOperar===true&&r.Status==='ABERTA'&&!released&&!pending)detail.append(depotChangeSection(r));
  if(points&&data.podeOperar!==true)detail.append(points);
  detail.append(historySection(data.eventos||[]));dialog.dataset.mode='detail';dialogTabs.hidden=false;organizeDetail(r,data);
 }
 const writeAction=(action,body,success)=>record&&write('/api/pc04/contratacoes/'+encodeURIComponent(record.ContratacaoId)+'/'+action,{versao:Number(record.Versao),...body},success);
 async function write(url,body,success,updateRow){
  if(busy)return;
  writing=true;
  const revision=epoch;
  lock(true);
  message.textContent='Verificando autorização...';
  let saved=false;
  try{
   if(window.jettaEnsureRecentMfa)await window.jettaEnsureRecentMfa();
   if(revision!==epoch)return;
   const {resultado}=await api(url,body);
   saved=true;
   window.dispatchEvent(new Event('jetta:notifications-refresh'));
   if(revision!==epoch)return;
   if(updateRow)updateRow(resultado);
   else{
    if(url==='/api/pc04/contratacoes')pageCursor=null;
    await list(revision);
    if(revision!==epoch)return;
    const data=await api('/api/pc04/contratacoes/'+encodeURIComponent(resultado.ContratacaoId));
    if(revision!==epoch)return;
    renderDetail(data);
   }
   message.textContent=typeof success==='function'?success(resultado):success;
  }catch(err){if(revision===epoch)message.textContent=(saved?'Operação salva; atualize a consulta. ':'Operação recusada: ')+err.message;}
  finally{if(revision===epoch){writing=false;lock(false);}}
 }
 window.addEventListener('jetta:auth',e=>{closeProviderComment();closeRelease(true);clearReleaseSelection();closeExclusion(true);exclusionRequests=[];canExclude=false;canRejectExclusion=false;closeDialog(true,!!e.detail&&(!account||String(account.id)===String(e.detail.id)));clearTimeout(filterTimer);account=e.detail||null;filters={};filterDraft={};pc05=false;epoch++;catalog=null;record=null;pageCursor=null;busy=false;content.replaceChildren();detail.replaceChildren();message.textContent='';});
 const host=document.getElementById('pc04Page');if(host)new MutationObserver(()=>{if(host.hidden){closeProviderComment();closeRelease(true);clearReleaseSelection();closeExclusion(true);closeDialog(true);clearTimeout(filterTimer);epoch++;busy=false;}}).observe(host,{attributes:true,attributeFilter:['hidden']});

 window.addEventListener('jetta:pc04',load);mount();
})();





