(()=>{
 const root=document.getElementById('fin01Page');if(!root)return;root.classList.add('fin01-model-a');
 const batchErrors={PREVIA_ALTERADA:'Dados alterados; confira uma nova prévia.',PREVIA_EXPIRADA:'A prévia expirou. Gere uma nova prévia do período.',PREVIA_INVALIDA:'A prévia está indisponível. Gere uma nova prévia do período.',PREVIA_DE_OUTRO_USUARIO:'Gere uma nova prévia com o usuário conectado.',PERIODO_MUITO_EXTENSO:'O período é muito extenso. Divida em períodos menores.',RECIBO_INDISPONIVEL:'Não foi possível emitir este recibo. Tente novamente.',PERMISSAO_NEGADA:'Seu perfil não permite esta operação.',MFA_RECENTE_OBRIGATORIO:'Valide a autenticação para continuar.',DATA_INVALIDA:'Informe as datas de início e fim válidas.',PERIODO_INVALIDO:'O fim do período deve ser igual ou posterior ao início.'};
 const labels={PRE_LIBERADO:'Pré-liberado',AGUARDANDO_PAGAMENTO:'Aguardando pagamento',RECIBO_GERADO:'Recibo gerado',PAGO:'Pago'};
 const isEstimated=row=>row.Situacao==='PRE_LIBERADO';
 const displayAmount=row=>row.ValorExibido??row.ValorLiberado;
 let filterTimer=null,detailSource=root;
 const selected=new Set();
 let canOperate=false,catalogOperate=false;
 let batchVersion=0,batchBusy=false,batchPreview=null,batchResults=[];
 let exportBusy=false,exportVersion=0,listBusy=false,exportReady=false;
 let rows=[],next=null,applied='',generation=0,detailGeneration=0,controller=new AbortController();
 const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
 const statusBadge=state=>el('span',labels[state]||'Situação indisponível','fin01-badge fin01-badge--'+({PRE_LIBERADO:'estimado',AGUARDANDO_PAGAMENTO:'pendente',RECIBO_GERADO:'recibo',PAGO:'pago'}[state]||'neutra'));
 const depotLabel=(name,costCenter)=>name+(costCenter?' · '+costCenter:'');
 root.innerHTML=`<form id="fin01Filters" class="fin01-grid">
 <label>Contratação<input name="numero" aria-label="Número da contratação" inputmode="numeric" pattern="[1-9][0-9]*" placeholder="Número exato"></label>
 <label>Prestador<select name="prestadorId" aria-label="Prestador"><option value="">Todos autorizados</option></select></label>
 <label>Depósito<select name="depositoId" aria-label="Depósito"><option value="">Todos autorizados</option></select></label>
 <label>Serviço desde<input name="inicio" type="date"></label><label>Serviço até<input name="fim" type="date"></label>
 <label>Situação<select name="situacao" aria-label="Situação"><option value="">Todas</option><option value="PRE_LIBERADAS_E_AGUARDANDO_PAGAMENTO" selected>Pré-liberadas e a pagar</option><option value="PRE_LIBERADO">Pré-liberadas</option><option value="AGUARDANDO_PAGAMENTO">Aguardando pagamento</option><option value="RECIBO_GERADO">Recibo gerado</option><option value="PAGO">Pago</option></select></label>
 <div class="fin01-actions fin01-filter-actions"><button type="submit">Aplicar filtros</button><button type="button" id="fin01Clear" class="secondary">Limpar filtros</button></div></form>
 <p id="fin01Message" role="status" aria-live="polite"></p>
 <div class="fin01-toolbar"><div class="fin01-list-caption"><span id="fin01Count">Contratações</span><span class="fin01-order"> · Número da contratação crescente</span></div><div class="fin01-actions fin01-main-actions">
 <details class="fin01-export"><summary aria-label="Exportar financeiro">Exportar</summary><div class="fin01-export-menu"><button type="button" data-fin01-export="xlsx">Exportar em Excel</button><button type="button" data-fin01-export="pdf">Exportar em PDF</button></div></details>
 <div id="fin01SelectionActions" hidden>
 <button type="button" id="fin02SelectedStart" disabled>Gerar recibos selecionados (0)</button>
 <span class="fin01-toolbar-selected-total" data-fin01-selected-total hidden>Valor selecionado <b></b></span>
 </div><button type="button" id="fin02BatchStart" hidden>Gerar recibos do período</button></div></div>
 <section id="fin02Batch" aria-label="Lote de recibos" aria-live="polite"></section>
 <div class="fin01-scroll fin01-queue" role="region" aria-label="Contratações no Financeiro">
 <table role="table"><thead role="rowgroup"><tr role="row">
 <th scope="col" role="columnheader" id="fin01SelectHeader" class="fin01-select-cell" hidden></th>
 <th scope="col" role="columnheader" class="fin01-number">Contratação</th><th scope="col" role="columnheader">Prestador / depósito</th>
 <th scope="col" role="columnheader" class="fin01-cost-center">Centro de custo</th><th scope="col" role="columnheader">Clientes</th>
 <th scope="col" role="columnheader">Serviço / atividade</th><th scope="col" role="columnheader" class="fin01-release">Liberação</th>
 <th scope="col" role="columnheader" class="fin01-money">Valor</th><th scope="col" role="columnheader" class="fin01-status">Situação</th>
 <th scope="col" role="columnheader" class="fin01-receipt">Recibo</th><th scope="col" role="columnheader" class="fin01-detail-cell"><span class="fin01-sr">Detalhes</span></th>
 </tr></thead><tbody id="fin01Rows" role="rowgroup"></tbody></table></div>
 <footer class="fin01-totals" id="fin01Totals" aria-live="polite">
 <span>Valor exibido <b id="fin01ShownValue"></b></span>
 <span id="fin01SelectedTotal" data-fin01-selected-total aria-atomic="true" hidden>Valor selecionado <b id="fin01SelectedValue"></b></span>
 <span>Pré-liberado <b id="fin01EstimatedValue"></b></span>
 <span>Liberado em aberto <b id="fin01PendingValue"></b></span>
 </footer><button type="button" id="fin01More" hidden>Carregar mais</button>
 <dialog id="fin01DetailDialog" aria-label="Detalhe financeiro"><section id="fin01Detail" aria-label="Detalhe financeiro" aria-live="polite"></section></dialog>`;
 const $=id=>document.getElementById(id),form=$('fin01Filters'),message=text=>$('fin01Message').textContent=text;
 const selectedTotals=root.querySelectorAll('[data-fin01-selected-total]');
 // Shared detail must remain renderable while the finance list is hidden by the statement.
 $('fin01DetailDialog').classList.add('view-section');root.parentElement.append($('fin01DetailDialog'));
 function exportControls(){root.querySelectorAll('[data-fin01-export]').forEach(button=>button.disabled=exportBusy||listBusy||!exportReady);}
 function resetExport(){exportVersion++;exportBusy=false;exportControls();}
 function currentFilters(){return new URLSearchParams([...new FormData(form)].filter(([,value])=>value)).toString();}
 async function exportFinance(format){
  if(exportBusy||listBusy||!exportReady||root.hidden||document.hidden)return;
  if(currentFilters()!==applied){message('Aplique os filtros alterados antes de exportar.');return;}
  const stamp=++exportVersion,revision=generation,signal=controller.signal,kind=format==='pdf'?'PDF':'Excel',mime=format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const valid=()=>stamp===exportVersion&&revision===generation&&!signal.aborted&&!root.hidden&&!document.hidden;
  exportBusy=true;exportControls();root.querySelector('.fin01-export').open=false;message('Preparando arquivo '+kind+'…');
  try{
   const response=await fetch('/api/financeiro/contratacoes/exportar.'+format+(applied?'?'+applied:''),{signal,credentials:'same-origin',cache:'no-store'});
   if(!valid())return;
   if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.erro==='EXPORTACAO_PDF_OCUPADA'?'Já existe uma exportação PDF em andamento. Tente novamente em instantes.':data.erro==='EXPORTACAO_MUITOS_REGISTROS'?'Há muitos registros para exportar. Use filtros mais específicos e tente novamente.':'Não foi possível exportar. Tente novamente em instantes.');}
   if(response.headers.get('content-type')?.split(';')[0].trim()!==mime)throw Error('O servidor não retornou um arquivo '+kind+' válido.');
   const blob=await response.blob();if(!valid())return;
   const filename=/filename="([^"\\/]+)"/.exec(response.headers.get('content-disposition')||'')?.[1];
   const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename&&/^[A-Za-z0-9_.-]+$/.test(filename)&&filename.endsWith('.'+format)?filename:'financeiro.'+format;link.hidden=true;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Arquivo '+kind+' exportado.');
  }catch(error){if(valid()&&error.name!=='AbortError')message(error.message);}
  finally{if(stamp===exportVersion){exportBusy=false;exportControls();}}
 }
 root.querySelectorAll('[data-fin01-export]').forEach(button=>button.addEventListener('click',()=>exportFinance(button.dataset.fin01Export)));
 function cancelFilterTimer(){clearTimeout(filterTimer);filterTimer=null;}
 function closeDetail(){detailGeneration++;$('fin01DetailDialog').close();$('fin01Detail').replaceChildren();}
 new MutationObserver(()=>{if(root.hidden){clearSelection();cancelFilterTimer();generation++;listBusy=false;exportReady=false;resetExport();if(detailSource===root)closeDetail();}}).observe(root,{attributes:true,attributeFilter:['hidden']});
 const statement=document.getElementById('fin05Page');if(statement)new MutationObserver(()=>{if(statement.hidden&&detailSource===statement)closeDetail();}).observe(statement,{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelFilterTimer();resetExport();}});
 $('fin01DetailDialog').addEventListener('close',()=>{if(!$('fin01DetailDialog').open){detailGeneration++;$('fin01Detail').replaceChildren();}});
 exportControls();
 const serviceDate=value=>value?value.split('-').reverse().join('/'):'—';
 const timestamp=value=>value?new Date(value.slice(0,23)+'Z').toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—';
 const amount=value=>Number(value??0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const cents=value=>BigInt(String(value??'0.00').replace('.',''));
 function sumAmount(records){const sum=records.reduce((sum,r)=>sum+cents(displayAmount(r)),0n);return amount(String(sum/100n)+'.'+String(sum%100n).padStart(2,'0'));}
 async function api(path,method='GET',body={}){const response=await fetch('/api/financeiro'+path,{signal:controller.signal,credentials:'same-origin',cache:'no-store',method,...(method==='POST'?{headers:{'Content-Type':'application/json','x-jetta-request':'web'},body:JSON.stringify(body)}:{})});const data=await response.json();if(!response.ok){const error=Error(batchErrors[data.erro]||data.erro||'Não foi possível consultar o financeiro.');error.codigo=data.codigo||data.erro;throw error;}return data;}
 function render(){
  const header=$('fin01SelectHeader'),headings=header.parentElement.cells;
  header.hidden=!canOperate;header.replaceChildren();
  if(canOperate){
   const checkbox=el('input');checkbox.type='checkbox';checkbox.id='fin01SelectAll';
   checkbox.setAttribute('aria-label',rows.some(isEstimated)?'Selecionar todas as contratações liberadas carregadas':'Selecionar todas as contratações carregadas');
   checkbox.addEventListener('change',()=>{
    for(const row of rows){if(isEstimated(row))continue;if(checkbox.checked)selected.add(String(row.ContratacaoId));else selected.delete(String(row.ContratacaoId));}
    selectionControls();
   });
   const label=el('label','Selecionar todas');label.htmlFor=checkbox.id;
   header.append(checkbox,label);
  }
  const target=$('fin01Rows');target.replaceChildren();
  if(!rows.length){const tr=el('tr'),td=el('td','Nenhuma contratação encontrada para os filtros informados.');tr.setAttribute('role','row');td.setAttribute('role','cell');td.colSpan=headings.length-Number(header.hidden);tr.append(td);target.append(tr);}
  for(const row of rows){const tr=el('tr');tr.dataset.contract=row.ContratacaoId;tr.setAttribute('role','row');
   let checkbox;
   if(canOperate){
    const td=el('td',undefined,'fin01-select-cell');
    if(!isEstimated(row)){
     checkbox=el('input');checkbox.type='checkbox';checkbox.id='fin01SelectContract'+row.ContratacaoId;checkbox.dataset.fin01Select=String(row.ContratacaoId);
     checkbox.setAttribute('aria-label','Selecionar contratação '+row.Numero);
     checkbox.addEventListener('change',()=>{if(checkbox.checked)selected.add(String(row.ContratacaoId));else selected.delete(String(row.ContratacaoId));selectionControls();});
     td.append(checkbox);
    }
    tr.append(td);
   }
   tr.append(el('td','#'+row.Numero,'fin01-number'));
   const provider=el('td',undefined,'fin01-provider'),providerName=el('strong',row.Prestador);
   if(checkbox){const label=el('label');label.htmlFor=checkbox.id;label.append(providerName);provider.append(label);}
   else provider.append(providerName);
   provider.append(el('small',row.Deposito));
   const clients=el('td',undefined,'fin01-clients');
   if(row.Clientes?.length)clients.append(...row.Clientes.map(client=>el('div',client.Nome)));
   else clients.textContent='—';
   tr.append(provider,el('td',row.CentroCusto||'—','fin01-cost-center'),clients);
   const service=el('td');service.append(el('span',serviceDate(row.DataServico)),el('small',row.Tipo));tr.append(service);
   const release=el('td',timestamp(row.LiberadoEmUtc),'fin01-release');tr.append(release,el('td',amount(displayAmount(row)),'fin01-money'));
   const status=el('td'),badge=statusBadge(row.Situacao);status.append(badge);tr.append(status);
   const td=el('td',undefined,'fin01-detail-cell'),button=el('button',undefined,'fin01-detail-button');button.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>';button.type='button';button.setAttribute('aria-label','Detalhes da contratação '+row.Numero);button.addEventListener('click',()=>detail(row.ContratacaoId,root));td.append(button);
   const receiptCell=el('td');
   if(isEstimated(row))receiptCell.textContent='Aguarda liberação';
   else if(row.Situacao==='PAGO'||row.ReciboId){
    const link=el('a','Abrir recibo','fin02-print');
    const receiptPath=row.Situacao==='PAGO'?'/pagamento/recibo':'/recibo/impressao';
    link.href='/api/financeiro/contratacoes/'+encodeURIComponent(row.ContratacaoId)+receiptPath;
    link.target='_blank';link.rel='noopener';
    link.setAttribute('aria-label','Abrir recibo da contratação '+row.Numero);receiptCell.append(link);
   }
   else if(canOperate){const emit=el('button','Gerar recibo');emit.type='button';emit.setAttribute('aria-label','Gerar recibo da contratação '+row.Numero);emit.addEventListener('click',()=>generateReceipt(row.ContratacaoId,emit,$('fin01Message')));receiptCell.append(emit);}
   else receiptCell.textContent='Ainda não emitido';
   tr.append(receiptCell,td);
   for(const cell of tr.cells){
    cell.setAttribute('role','cell');
    cell.dataset.label=headings[cell.cellIndex+Number(header.hidden)].textContent;
   }
   target.append(tr);
  }$('fin01More').hidden=!next;$('fin01Count').textContent=rows.length+' contratações'+(next?' carregadas':'');
  selectionControls();
  $('fin01ShownValue').textContent=sumAmount(rows);
  $('fin01EstimatedValue').textContent=sumAmount(rows.filter(isEstimated));
  $('fin01PendingValue').textContent=sumAmount(rows.filter(r=>r.Situacao==='AGUARDANDO_PAGAMENTO'||r.Situacao==='RECIBO_GERADO'));
 }
 function clearSelection(){selected.clear();selectionControls();}
 function selectionControls(){
  const selectable=rows.filter(row=>!isEstimated(row)),available=new Set(selectable.map(row=>String(row.ContratacaoId)));
  for(const key of selected)if(!available.has(key))selected.delete(key);
  const ready=canOperate&&catalogOperate&&!batchBusy&&!listBusy&&exportReady&&currentFilters()===applied;
  $('fin01SelectionActions').hidden=!canOperate||!catalogOperate;
  const button=$('fin02SelectedStart');button.disabled=!ready||!selected.size;button.textContent='Gerar recibos selecionados ('+selected.size+')';
  const showSelectedTotal=canOperate&&catalogOperate&&selected.size>0;
  const subtotal=showSelectedTotal?sumAmount(selectable.filter(row=>selected.has(String(row.ContratacaoId)))):'';
  for(const total of selectedTotals){
   const value=total.querySelector('b');
   if(value.textContent!==subtotal)value.textContent=subtotal;
   total.hidden=!showSelectedTotal;
  }
  root.querySelectorAll('[data-fin01-select]').forEach(box=>{box.checked=selected.has(box.dataset.fin01Select);box.disabled=!ready;box.closest('tr').classList.toggle('fin01-selected',box.checked);});
  root.querySelectorAll('.fin01-queue button[aria-label^="Gerar recibo"]').forEach(button=>button.disabled=batchBusy||listBusy);
  const all=$('fin01SelectAll');if(all){all.checked=selectable.length>0&&selected.size===selectable.length;all.indeterminate=selected.size>0&&selected.size<selectable.length;all.disabled=!ready||!selectable.length;}
 }
 async function generateSelected(){
  if($('fin02SelectedStart').disabled||batchBusy)return;
  const chosen=rows.filter(row=>!isEstimated(row)&&selected.has(String(row.ContratacaoId))),revision=generation,signal=controller.signal;
  batchReset();const stamp=batchVersion;batchBusy=true;batchControls();
  const valid=()=>revision===generation&&stamp===batchVersion&&!signal.aborted&&!root.hidden;
  const results=[];
  try{
   for(const row of chosen){
    if(!valid())return;
    $('fin02Batch').replaceChildren(el('p','Gerando recibos selecionados: '+(results.length+1)+' de '+chosen.length+'…'));
    const result={contratacaoId:String(row.ContratacaoId),numero:row.Numero};
    if(row.ReciboId)results.push({...result,estado:'JA_EMITIDO'});
    else try{const data=await api('/contratacoes/'+encodeURIComponent(row.ContratacaoId)+'/recibo','POST');results.push({...result,estado:data.jaExistia?'JA_EMITIDO':'GERADO'});}
    catch(error){if(!valid()||error.name==='AbortError')return;results.push({...result,estado:'FALHA',erro:error.codigo||error.message});if(['PERMISSAO_NEGADA','MFA_RECENTE_OBRIGATORIO'].includes(error.codigo))break;}
   }
   if(!valid())return;
   batchResults=results;batchBusy=false;
   showBatchResults(results.filter(r=>r.estado==='GERADO').length+' gerados; '+results.filter(r=>r.estado==='JA_EMITIDO').length+' já emitidos; '+results.filter(r=>r.estado==='FALHA').length+' falhas.');
   await load();
  }finally{if(signal===controller.signal){if(batchBusy&&stamp===batchVersion&&revision!==generation)batchReset();batchBusy=false;batchControls();}}
 }
 $('fin02SelectedStart').addEventListener('click',generateSelected);
 function batchReset(){batchVersion++;batchPreview=null;batchResults=[];$('fin02Batch').replaceChildren();}
 function batchControls(){ $('fin02BatchStart').hidden=!catalogOperate;$('fin02BatchStart').disabled=batchBusy;selectionControls(); }
 function batchTable(records,result=false){
  const scroll=el('div',undefined,'fin01-scroll'),table=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label',result?'Resultado dos recibos em lote':'Prévia dos recibos em lote');
  for(const label of result?['Contratação','Resultado','Detalhe']:['Contratação','Prestador','Depósito','Data do serviço','Valor liberado'])hr.append(el('th',label));head.append(hr);table.append(head,body);
  for(const r of records){const tr=el('tr');for(const value of result?[r.numero,{GERADO:'Gerado',JA_EMITIDO:'Já emitido',FALHA:'Falha'}[r.estado]||r.estado,batchErrors[r.erro]||r.erro||'']:[r.Numero,r.Prestador,r.Deposito,serviceDate(r.DataServico),amount(r.ValorLiberado)])tr.append(el('td',value));body.append(tr);}scroll.append(table);return scroll;
 }
 function batchButton(text,action){const button=el('button',text);button.type='button';button.disabled=batchBusy;button.addEventListener('click',action);return button;}
 function showBatchResults(summary){const target=$('fin02Batch');target.replaceChildren(el('h3','Resultado da geração'),el('p',summary),el('p','A geração do recibo não confirma o pagamento.'),batchTable(batchResults,true));const actions=el('div',undefined,'fin01-actions');
  if(batchPreview&&batchResults.some(r=>r.estado==='FALHA'&&r.erro!=='PREVIA_ALTERADA'))actions.append(batchButton('Tentar novamente pendentes',runBatch));
  if(batchResults.some(r=>r.erro==='PREVIA_ALTERADA')){target.append(el('p','A prévia foi alterada. Gere uma nova prévia do período antes de confirmar.'));actions.append(batchButton('Gerar nova prévia',previewBatch));}
  if(batchResults.some(r=>['GERADO','JA_EMITIDO'].includes(r.estado)))actions.append(batchButton('Imprimir recibos gerados',printBatch));target.append(actions);
 }
 async function previewBatch(){if(batchBusy||!catalogOperate)return;cancelFilterTimer();message('');batchReset();const target=$('fin02Batch'),inicio=form.elements.inicio.value,fim=form.elements.fim.value;
  if(!inicio||!fim){target.append(el('p','Informe o início e o fim do período.'));return;}
  if(fim<inicio){target.append(el('p','O fim do período deve ser igual ou posterior ao início.'));return;}
  const query=new URLSearchParams({inicio,fim});for(const name of ['depositoId','prestadorId','numero'])if(form.elements[name].value)query.set(name,form.elements[name].value);
  if(form.elements.numero.value&&!/^[1-9]\d*$/.test(form.elements.numero.value)){target.append(el('p','Informe um número de contratação válido.'));return;}
  if(currentFilters()!==applied)load();
  const stamp=batchVersion,requestSignal=controller.signal;batchBusy=true;batchControls();target.append(el('p','Consultando todas as contratações do período…'));
  try{const data=await api('/recibos/previa?'+query);if(stamp!==batchVersion)return;target.replaceChildren(el('h3','Prévia do lote'),el('p','Inclui somente contratações liberadas sem recibo no período, independentemente do filtro Situação. O período inclui as duas datas.'));
   if(!data.quantidade){target.append(el('p','Nenhuma contratação liberada sem recibo neste período.'));return;}
   batchPreview=data.previa;target.append(el('p',data.quantidade+' contratações; total '+amount(data.total)+'. '+data.jaEmitidos+' já possuem recibo e ficam fora do lote.'),batchTable(data.registros));batchBusy=false;
   const actions=el('div',undefined,'fin01-actions');actions.append(batchButton('Confirmar geração',runBatch),batchButton('Cancelar',()=>{batchReset();batchControls();}));target.append(actions);
  }catch(error){if(stamp===batchVersion&&error.name!=='AbortError')target.replaceChildren(el('p',error.message));}
  finally{if(!requestSignal.aborted){batchBusy=false;batchControls();}}
 }
 async function runBatch(){if(batchBusy||!batchPreview||!catalogOperate)return;const stamp=batchVersion,token=batchPreview,requestSignal=controller.signal;batchBusy=true;batchControls();$('fin02Batch').querySelectorAll('button').forEach(b=>b.disabled=true);
  try{const data=await api('/recibos/gerar','POST',{previa:token});if(stamp!==batchVersion)return;batchResults=data.resultados;batchBusy=false;showBatchResults(data.gerados+' gerados; '+data.ignorados+' já emitidos; '+data.falhas+' falhas.');await load();}
  catch(error){if(stamp===batchVersion&&error.name!=='AbortError'){batchBusy=false;if(['PREVIA_ALTERADA','PREVIA_EXPIRADA','PREVIA_INVALIDA','PREVIA_DE_OUTRO_USUARIO'].includes(error.codigo)||error.message.includes('PREVIA_ALTERADA')){batchPreview=null;if(batchResults.length){showBatchResults(error.message);$('fin02Batch').append(batchButton('Gerar nova prévia',previewBatch));}else $('fin02Batch').replaceChildren(el('p',error.codigo==='PREVIA_ALTERADA'?'A prévia foi alterada. Gere uma nova prévia do período antes de confirmar.':error.message),batchButton('Gerar nova prévia',previewBatch));return;}showBatchResults('Não foi possível concluir a geração: '+error.message);if(!batchResults.length)$('fin02Batch').append(batchButton('Tentar novamente pendentes',runBatch));}}
  finally{if(!requestSignal.aborted){batchBusy=false;batchControls();$('fin02Batch').querySelectorAll('button').forEach(b=>b.disabled=false);}}
 }
 async function printBatch(){if(batchBusy||!catalogOperate)return;const ids=batchResults.filter(r=>['GERADO','JA_EMITIDO'].includes(r.estado)).map(r=>String(r.contratacaoId));if(!ids.length)return;
  const popup=window.open('about:blank','_blank');if(!popup){$('fin02Batch').append(el('p','Permita a abertura de janelas para imprimir os recibos.'));return;}popup.opener=null;const stamp=batchVersion,requestSignal=controller.signal;batchBusy=true;batchControls();$('fin02Batch').querySelectorAll('button').forEach(b=>b.disabled=true);
  try{const response=await fetch('/api/financeiro/recibos/impressao',{signal:controller.signal,credentials:'same-origin',cache:'no-store',method:'POST',headers:{'Content-Type':'application/json','x-jetta-request':'web'},body:JSON.stringify({contratacaoIds:ids})});if(!response.ok)throw Error('Não foi possível preparar a impressão.');const html=await response.text();if(stamp!==batchVersion){popup.close();return;}popup.addEventListener('load',()=>{if(!popup.closed){popup.focus();popup.print();}},{once:true});popup.document.open();popup.document.write(html);popup.document.close();}
  catch(error){popup.close();if(stamp===batchVersion&&error.name!=='AbortError')$('fin02Batch').append(el('p',error.message));}
  finally{if(!requestSignal.aborted){batchBusy=false;batchControls();$('fin02Batch').querySelectorAll('button').forEach(b=>b.disabled=false);}}
 }
 $('fin02BatchStart').addEventListener('click',previewBatch);
 function validFilters(report=false){
  if(!form.checkValidity()){if(report)form.reportValidity();message('Informe um número de contratação válido e datas válidas.');return false;}
  if(form.elements.inicio.value&&form.elements.fim.value&&form.elements.inicio.value>form.elements.fim.value){message(batchErrors.PERIODO_INVALIDO);return false;}return true;
 }
 function filtersChanged(event){
  cancelFilterTimer();if(event.type==='change'&&currentFilters()===applied)return;
  clearSelection();batchReset();batchControls();generation++;closeDetail();exportReady=false;listBusy=false;resetExport();$('fin01More').hidden=true;
  if(!validFilters())return;message('Atualizando filtros…');
  const delay=event.type==='change'?0:350;
  filterTimer=setTimeout(()=>{filterTimer=null;if(!root.hidden&&!document.hidden)load();},delay);
 }
 for(const event of ['input','change'])form.addEventListener(event,filtersChanged);
 async function generateReceipt(key,button,feedback){
  if(button.disabled||batchBusy||listBusy)return;const stamp=detailGeneration,listStamp=generation,source=button.closest('#fin01DetailDialog')?detailSource:root;
  button.disabled=true;feedback.textContent='Gerando recibo…';
   try{await api('/contratacoes/'+encodeURIComponent(key)+'/recibo','POST');if(stamp!==detailGeneration||listStamp!==generation){if(button.isConnected&&listStamp===generation)feedback.textContent='Recibo gerado. Atualize a consulta para visualizá-lo.';return;}await load();await detail(key,source);}
  catch(error){if(stamp===detailGeneration&&listStamp===generation&&error.name!=='AbortError'){feedback.textContent=error.message;button.disabled=false;}}
  finally{if(button.isConnected)button.disabled=false;}
 }
 function detailHeading(key,title){const heading=el('div',undefined,'fin01-detail-heading'),close=el('button','Fechar detalhes','secondary');close.type='button';close.addEventListener('click',()=>closeDetail());heading.append(el('h3',title),close);return heading;}
 function detailContent(key,title,...nodes){const body=el('div',undefined,'fin01-detail-body');body.append(...nodes);$('fin01Detail').replaceChildren(detailHeading(key,title),body);return body;}
 async function detail(key,source=root){detailSource=source;const stamp=++detailGeneration;let target=detailContent(key,'Contratação',el('p','Consultando detalhes…'));if(!$('fin01DetailDialog').open)$('fin01DetailDialog').showModal();$('fin01DetailDialog').scrollTop=0;
  try{const {registro:r,podeOperar,podeEmitirRecibo}=await api('/contratacoes/'+encodeURIComponent(key));if(stamp!==detailGeneration)return;
   target=detailContent(key,'Contratação #'+r.Numero);
   const dl=el('dl'),estimated=isEstimated(r);
   const releaseFields=estimated?[]:[['Responsável pela liberação',r.LiberadoPor||'Não identificado'],['Liberado em (Brasília)',timestamp(r.LiberadoEmUtc)]];
   for(const [label,value] of [['Prestador',r.Prestador],['Depósito',r.Deposito],['Centro de custo',r.CentroCusto],['Cidade / UF',r.Cidade+' / '+r.Estado],['Atividade',r.Tipo],['Data do serviço',serviceDate(r.DataServico)],[estimated?'Valor previsto':'Valor liberado',amount(displayAmount(r))],['Situação',labels[r.Situacao]],...releaseFields,['Gestor responsável',r.GestorResponsavel]]){const dd=el('dd');if(label==='Situação')dd.append(statusBadge(r.Situacao));else dd.textContent=value||'—';dl.append(el('dt',label),dd);}target.append(dl);
   const hours=el('details',undefined,'fin01-hours'),times=el('dl');hours.append(el('summary','Horários da contratação'));
   for(const [label,value]of [['Início previsto',r.InicioPrevisto],['Fim previsto',r.FimPrevisto],['Entrada real',r.EntradaReal],['Saída real',r.SaidaReal]])times.append(el('dt',label),el('dd',value?.replace('T',' ')||'—'));hours.append(times);target.append(hours);
   if(estimated){target.append(el('p','Aguarda liberação para emitir recibo e registrar a baixa.'));return;}
   const receiptActions=el('div',undefined,'fin01-actions'),receiptMessage=el('p');receiptMessage.setAttribute('role','status');receiptMessage.setAttribute('aria-live','polite');
   if(r.ReciboId){
    target.append(el('p','Recibo emitido em '+serviceDate(r.DataEmissao)+'.'+(r.Situacao==='PAGO'?'':' O valor continua pendente até a confirmação do pagamento com recibo assinado.')));
    if(r.ReciboCompativel===false||r.ReciboCompativel===0)target.append(el('p','A contratação mudou após a emissão. O recibo original foi preservado; não pode ser usado para baixar uma origem divergente.'));
    const link=el('a','Abrir recibo para impressão','fin02-print');link.href='/api/financeiro/contratacoes/'+encodeURIComponent(key)+'/recibo/impressao';link.target='_blank';link.rel='noopener';receiptActions.append(link);
   }else if(podeEmitirRecibo??podeOperar){
    const emit=el('button','Gerar recibo');emit.type='button';receiptActions.append(emit);
    emit.addEventListener('click',()=>generateReceipt(key,emit,receiptMessage));
   }
   target.append(receiptActions,receiptMessage);await paymentDetail(key,r,podeOperar,target,stamp);
  }catch(error){if(stamp===detailGeneration&&error.name!=='AbortError')detailContent(key,'Contratação',el('p',error.message));}
 }
 async function paymentDetail(key,r,podeOperar,target,stamp){
  const box=el('section',undefined,'fin03-payment');box.setAttribute('aria-label','Pagamento e evidências');target.append(box);
  try{
   const data=await api('/contratacoes/'+encodeURIComponent(key)+'/pagamento');if(stamp!==detailGeneration)return;
   const payment=data.pagamento;box.append(el('h4','Pagamento e evidências'));
   if(payment)box.append(el('p','Data do pagamento: '+serviceDate(payment.DataPagamento)),el('p','Valor integral: '+amount(payment.Valor)),el('p','Confirmado no sistema em '+timestamp(payment.ConfirmadoEmUtc)+' (Brasília).'));
   const attachments=el('ul');for(const [i,a] of (data.anexos||[]).entries()){
    const item=el('li'),link=el('a','Baixar '+a.Nome+' — versão '+(i+1));link.href='/api/financeiro/contratacoes/'+encodeURIComponent(key)+'/anexos/'+encodeURIComponent(a.AnexoId);item.append(link);attachments.append(item);
   }if(attachments.childElementCount)box.append(attachments);
   const feedback=el('p');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');box.append(feedback);
   let busy=false;
   const mutate=async(suffix,body,button)=>{
    if(busy||stamp!==detailGeneration)return;busy=true;const controls=[...box.querySelectorAll('input,button')],disabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);feedback.textContent='Registrando…';
    try{await api('/contratacoes/'+encodeURIComponent(key)+'/pagamento'+suffix,'POST',body);if(stamp!==detailGeneration)return;const source=detailSource;await load();await detail(key,source);}
    catch(error){if(stamp===detailGeneration&&error.name!=='AbortError'){feedback.textContent=error.message;controls.forEach((c,i)=>c.disabled=disabled[i]);button.disabled=false;}}
    finally{busy=false;}
   };
   function upload(labelText,buttonText,suffix){
    const form=el('form',undefined,'fin03-form'),label=el('label',labelText),input=el('input');input.type='file';input.accept='.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';label.append(input);
    const hint=el('p','PDF, PNG ou JPEG, até 5 MiB. Anexe o recibo assinado, legível.','fin01-period'),button=el('button',buttonText);button.disabled=true;
    input.addEventListener('change',()=>{button.disabled=!input.files.length;feedback.textContent='';});
    form.append(label,hint,button);box.append(form);
    form.addEventListener('submit',async event=>{event.preventDefault();if(busy)return;const file=input.files[0];if(!file)return;
     if(file.size===0||file.size>5*1024*1024||!['application/pdf','image/png','image/jpeg'].includes(file.type)){feedback.textContent='Selecione PDF, PNG ou JPEG de até 5 MiB.';return;}
     button.disabled=true;input.disabled=true;
     try{
      const conteudoBase64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Não foi possível ler o arquivo.'));reader.readAsDataURL(file);});
      if(stamp!==detailGeneration)return;input.disabled=false;button.disabled=false;
      await mutate(suffix,{...(payment?{baixaId:payment.BaixaId,anexoId:payment.AnexoId}:{reciboId:r.ReciboId,baixaAnteriorId:data.ultimaBaixaId??null}),arquivo:{nome:file.name,tipo:file.type,conteudoBase64}},button);
     }catch(error){if(stamp===detailGeneration){feedback.textContent=error.message;button.disabled=false;input.disabled=false;}}
    });
   }
   if(payment){
    if(podeOperar&&data.podeOperar){
     upload('Novo recibo assinado','Substituir anexo','/anexo');
     const form=el('form',undefined,'fin03-form'),label=el('label','Motivo do desfazimento'),reason=el('input'),undo=el('button','Desfazer baixa');reason.type='text';reason.maxLength=800;reason.required=true;label.append(reason);undo.className='secondary';undo.disabled=true;
     reason.addEventListener('input',()=>undo.disabled=!reason.value.trim());form.append(label,el('p','A correção restaura a pendência e mantém o recibo e o histórico.'),undo);box.append(form);
     form.addEventListener('submit',event=>{event.preventDefault();if(reason.value.trim())mutate('/desfazer',{baixaId:payment.BaixaId,anexoId:payment.AnexoId,motivo:reason.value.trim()},undo);});
    }
   }else if((data.podeConfirmarPagamento??(podeOperar&&data.podeOperar))&&r.ReciboId&&r.ReciboCompativel!==false&&r.ReciboCompativel!==0)upload('Recibo assinado','Confirmar pagamento integral','');
   box.append(el('h4','Histórico financeiro'));const history=el('ol');
   const actions={FIN02_EMITIR:'Recibo emitido',FIN03_CONFIRMAR:'Pagamento confirmado',FIN03_DESFAZER:'Baixa desfeita',FIN03_SUBSTITUIR:'Anexo substituído'};
   for(const item of data.historico||[]){let details={};try{details=JSON.parse(item.DetalhesJson||'{}');}catch{}const actor=details.ator?.nome||item.AtorNome||'Usuário não identificado';history.append(el('li',(actions[item.Acao]||item.Acao)+' — '+actor+' — '+timestamp(item.CriadoEmUtc)+(details.motivo||item.Motivo?' — '+(details.motivo||item.Motivo):'')));}
   box.append(history.childElementCount?history:el('p','Nenhuma ação financeira registrada.'));
  }catch(error){if(stamp===detailGeneration&&error.name!=='AbortError')box.replaceChildren(el('p','Não foi possível consultar pagamento e evidências: '+error.message));}
 }
 async function load(more=false){cancelFilterTimer();resetExport();listBusy=true;exportReady=false;exportControls();const stamp=++generation;closeDetail();
  if(!more){clearSelection();applied=new URLSearchParams([...new FormData(form)].filter(([,value])=>value)).toString();rows=[];next=null;render();}
  selectionControls();
  const query=new URLSearchParams(applied);if(more&&next)query.set('cursor',next);
  $('fin01More').disabled=true;message('Consultando…');
  try{const data=await api('/contratacoes?'+query);if(stamp!==generation)return;
   exportReady=true;canOperate=(data.podeEmitirRecibo??data.podeOperar)===true;rows=more?[...new Map([...rows,...data.registros].map(r=>[String(r.ContratacaoId),r])).values()]:data.registros;next=data.proximaPagina;render();message('Consulta atualizada.');
  }catch(error){if(stamp!==generation||error.name==='AbortError')return;clearSelection();rows=[];next=null;render();message(error.message);
  }finally{if(stamp===generation){listBusy=false;exportControls();selectionControls();$('fin01More').disabled=false;}}
 }
 function options(name,values,key){const select=form.elements[name],selected=select.value;select.replaceChildren(new Option('Todos autorizados',''),...values.map(row=>new Option(name==='depositoId'?depotLabel(row.Nome,row.CentroCusto):row.Nome,row[key])));if([...select.options].some(o=>o.value===selected))select.value=selected;}
 form.addEventListener('submit',event=>{event.preventDefault();cancelFilterTimer();if(validFilters(true))load();});$('fin01More').addEventListener('click',()=>load(true));
 $('fin01Clear').addEventListener('click',()=>{cancelFilterTimer();form.reset();batchReset();batchControls();load();});
 window.addEventListener('jetta:fin01',async()=>{const signal=controller.signal;
   try{const data=await api('/catalogo');if(signal.aborted)return;catalogOperate=(data.podeEmitirRecibo??data.podeOperar)===true;batchControls();options('depositoId',data.depositos,'DepositoId');options('prestadorId',data.prestadores,'PrestadorId');await load();}catch(error){if(!signal.aborted)message(error.message);}
 });
 window.addEventListener('jetta:fin01-open',event=>{const key=String(event.detail??'');if(!/^[1-9]\d*$/.test(key)||!window.jettaAccount?.fin01)return;const source=statement&&!statement.hidden?statement:!root.hidden?root:null;if(source)detail(key,source);});
 window.addEventListener('jetta:auth',()=>{cancelFilterTimer();closeDetail();exportReady=false;listBusy=false;resetExport();canOperate=false;catalogOperate=false;clearSelection();batchReset();batchBusy=false;batchControls();generation++;controller.abort();controller=new AbortController();rows=[];next=null;applied='';form.reset();options('depositoId',[],'DepositoId');options('prestadorId',[],'PrestadorId');render();message('');});
})();
