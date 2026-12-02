// Daily attendance view. PC04 owns visibility, contract values and service dates.
(()=>{
 const host=document.getElementById('diariasPage');if(!host)return;
 const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const btn=(text,action,cls='')=>{const e=make('button',text,cls);e.type='button';e.onclick=action;return e;};
 const yes=v=>v===true||v===1||v===1n||v==='1';
 const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const singleDay=date=>({start:date,end:date});
 function weekPeriod(date,weeksBack){
  const day=new Date(date+'T00:00:00Z');
  const offset=(day.getUTCDay()+6)%7;
  day.setUTCDate(day.getUTCDate()-offset-7*weeksBack);
  const start=day.toISOString().slice(0,10);
  day.setUTCDate(day.getUTCDate()+6);
  return {start,end:day.toISOString().slice(0,10)};
 }
 const samePeriod=(a,b)=>a.start===b.start&&a.end===b.end;
 const formatDate=d=>d?.split('-').reverse().join('/')||'—';
 const time=d=>String(d||'').slice(11,16)||'—';
 const roles=()=>[window.jettaAccount?.perfil,...(window.jettaAccount?.funcoes||[])];
 const allowed=()=>!!window.jettaAccount?.pc04&&!!window.jettaAccount?.pc05&&roles().some(r=>['ADMIN','COORDENADOR','GESTOR'].includes(r));
 // Sum integer cents so all values remain exact, including large contracts.
 function cents(value){const v=String(value??'');if(!/^\d+(?:\.\d{1,2})?$/.test(v))return null;const [whole,fraction='']=v.split('.');return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));}
 const money=value=>value===null?'—':'R$ '+(value/100n).toLocaleString('pt-BR')+','+String(value%100n).padStart(2,'0');
 async function api(url){let res;try{res=await(window.jettaProtectedFetch||fetch)(url,{credentials:'same-origin',cache:'no-store'});}catch{throw Error('Conexão indisponível. Tente atualizar.');}const data=await res.json().catch(()=>null);if(!res.ok||!data)throw Error(res.status>=500?'Falha técnica. Tente atualizar.':'Consulta indisponível para seu acesso.');return data;}
 let period=singleDay(today()),depot='',query='',rows=[],view=null,epoch=0,loading=false,loadError=false;
 const openDays=new Set();
 const status=make('p','','diarias-message');status.role='status';status.setAttribute('aria-live','polite');const content=make('div');host.append(status,content);
 function reset(){epoch++;loading=false;loadError=false;rows=[];view=null;content.replaceChildren();status.textContent='';}
 function group(r){if(r.Status==='CANCELADA')return 'cancelled';if(r.HorarioPendenteId)return 'pending';if(r.SaidaReal||r.Status==='LIBERADA'||r.PagoEmUtc||yes(r.LiberacaoBloqueada))return 'done';return r.EntradaReal?'exit':'entry';}
 const mainStages=[['entry','Aguardando entrada'],['exit','Em serviço'],['done','Concluídas','concluída']];
 const exceptionStages=[['pending','Com pendência'],['cancelled','Canceladas','cancelada']];
 const normalize=value=>value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const dailyCount=count=>count+(count===1?' diária':' diárias');
 const plannedCount=count=>dailyCount(count)+(count===1?' prevista':' previstas');
 function plannedTotals(records){
  let count=0,total=0n;
  for(const row of records){
   if(row.Status==='CANCELADA')continue;
   count++;
   const amount=cents(row.Valor);
   total=total===null||amount===null?null:total+amount;
  }
  return {count,total};
 }
 function summary(searching){
  const multiDay=period.start!==period.end;
  const label=searching?'Total previsto do depósito':multiDay?'Valor previsto no período':'Valor total do dia';
  const dateLabel=formatDate(period.start)+(multiDay?' a '+formatDate(period.end):'');
  const section=make('section',undefined,'diarias-total');section.id='diariasTotal';section.setAttribute('aria-label',label);
  const {count,total}=plannedTotals(rows),unavailable=loadError||total===null;
  const subtitle=loading?'Calculando as diárias…':unavailable?'Atualize a consulta para conferir os valores.':plannedCount(count)+' · '+dateLabel;
  const title=make('div');title.append(make('span',label,'diarias-total-label'),make('small',subtitle));
  section.append(title,make('strong',loading?'—':unavailable?'Indisponível':money(total)));
  return section;
 }
 function person(r,key){
  const link=make('a',undefined,'diarias-person');link.href='#contratacoes/'+encodeURIComponent(r.ContratacaoId)+'/resumo';link.setAttribute('aria-label','Abrir contratação '+r.Numero+' de '+r.Prestador);
  link.addEventListener('click',e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();location.hash=link.hash;window.dispatchEvent(new CustomEvent('jetta:go',{detail:'contratacoes'}));});
  const info=make('div',undefined,'diarias-person-info');info.append(make('strong',r.Prestador),make('span','#'+r.Numero+' · '+(r.Tipo||'Atividade não informada'),'diarias-person-meta'));
  const amount=make('span',money(cents(r.Valor)),'diarias-person-value');amount.setAttribute('aria-label','Valor da diária');if(amount.textContent.length>18)link.classList.add('diarias-person-wide');link.append(info,amount);
  const times=make('div',undefined,'diarias-person-times');times.append(make('span','Previsto '+time(r.InicioPrevisto)+' – '+time(r.FimPrevisto)));
  if(r.EntradaReal)times.append(make('span','Entrada '+time(r.EntradaReal)));if(r.SaidaReal)times.append(make('span','Saída '+time(r.SaidaReal)));link.append(times);
  if(key==='pending')link.append(make('small','Horários aguardando aprovação','diarias-person-note'));
  if(key==='cancelled')link.append(make('small','Fora do total previsto','diarias-person-note'));
  if(key==='done'&&!r.SaidaReal)link.append(make('small',r.PagoEmUtc?'Pagamento registrado':'Contratação liberada','diarias-person-note'));
  return link;
 }
 function section(key,label,filtered,secondary=false){
  const group=make(secondary?'details':'section',undefined,'diarias-group '+key);group.dataset.status=key;
  const heading=make(secondary?'summary':'h2');heading.append(make('span',label),make('b',filtered.length));group.append(heading);if(secondary)group.open=key==='pending'&&filtered.length>0;
  const list=make('div',undefined,'diarias-group-list');for(const row of filtered)list.append(person(row,key));if(!filtered.length)list.append(make('p',loading?'Carregando…':query.trim()?'Nenhum prestador para esta busca.':'Nenhum prestador neste grupo.','diarias-empty'));group.append(list);return group;
 }
 function groupRows(records){
  const byStatus={entry:[],exit:[],done:[],pending:[],cancelled:[]};
  for(const row of records)byStatus[group(row)].push(row);
  return byStatus;
 }
 function dailyBoard(byStatus,onlyPopulated=false){
  const board=make('div',undefined,'diarias-board');
  const exceptions=make('div',undefined,'diarias-exceptions');
  for(const [key,label] of mainStages){
   if(!onlyPopulated||byStatus[key].length)board.append(section(key,label,byStatus[key]));
  }
  for(const [key,label] of exceptionStages){
   if(!onlyPopulated||byStatus[key].length)exceptions.append(section(key,label,byStatus[key],true));
  }
  return [board,exceptions].filter(container=>container.childElementCount);
 }
 function stageCounts(byStatus){
  const statuses=make('span',undefined,'diarias-day-statuses');
  const presentExceptions=exceptionStages.filter(([key])=>byStatus[key].length);
  for(const [key,label,singular] of [...mainStages,...presentExceptions]){
   const count=byStatus[key].length;
   const text=count===1&&singular?singular:label.toLowerCase();
   const status=make('span',undefined,'diarias-day-status '+key);
   status.append(make('b',String(count)), ' '+text);
   statuses.append(status);
  }
  return statuses;
 }
 function groupByDate(records){
  const days=new Map();
  for(const row of records){
   if(!days.has(row.DataServico))days.set(row.DataServico,[]);
   days.get(row.DataServico).push(row);
  }
  return days;
 }
 function dayList(filtered,searching){
  const list=make('div',undefined,'diarias-days');
  const allByDate=groupByDate(rows),visibleByDate=searching?groupByDate(filtered):allByDate;
  for(const date of [...visibleByDate.keys()].sort().reverse()){
   const details=make('details',undefined,'diarias-day');
   const title=make('summary',undefined,'diarias-day-summary');
   const day=make('time',formatDate(date));day.dateTime=date;
   const dailyRows=allByDate.get(date),byStatus=groupRows(dailyRows);
   const {count,total}=plannedTotals(dailyRows);
   const overview=make('span',undefined,'diarias-day-overview');
   overview.append(make('span',plannedCount(count),'diarias-day-count'),stageCounts(byStatus));
   title.append(day,overview,make('strong',total===null?'Indisponível':money(total)));
   details.append(title);
   details.open=openDays.has(date);
   const showCards=()=>{
    if(details.childElementCount!==1)return;
    const visibleByStatus=searching?groupRows(visibleByDate.get(date)):byStatus;
    details.append(...dailyBoard(visibleByStatus,true));
   };
   if(details.open)showCards();
   details.ontoggle=()=>{
    if(!details.isConnected)return;
    if(details.open){openDays.add(date);showCards();}
    else openDays.delete(date);
   };
   list.append(details);
  }
  return list;
 }
 function renderResults(){
  const {results}=view;
  const term=normalize(query.trim());
  results.replaceChildren(summary(Boolean(term)));
  if(loading||loadError)return;
  const multiDay=period.start!==period.end;
  const filtered=term?rows.filter(r=>normalize(r.Prestador+' '+r.Numero).includes(term)):rows;
  if(!filtered.length){
   const empty=term&&rows.length?'Nenhum prestador para esta busca.':multiDay?'Nenhuma contratação neste período.':'Nenhuma contratação neste dia.';
   results.append(make('p',empty,'diarias-empty-day'));
   return;
  }
  if(term||!multiDay){
   const caption=make('div',undefined,'diarias-list-caption');
   caption.append(make('span',term?filtered.length+' de '+dailyCount(rows.length)+' na busca':dailyCount(rows.length)+' no dia'));
   results.append(caption);
  }
  if(multiDay)results.append(dayList(filtered,Boolean(term)));
  else results.append(...dailyBoard(groupRows(filtered)));
 }
 function dateField(label,id,value,errorId){
  const field=make('label',label),input=make('input');
  input.id=id;input.type='date';input.min='2000-01-01';input.max='9998-12-31';input.required=true;input.value=value;
  input.setAttribute('aria-describedby',errorId);field.append(input);
  return {field,input};
 }
 function filtersFor(catalog){
  const form=make('form',undefined,'diarias-filters');form.noValidate=true;
  const searchLabel=make('label','Buscar prestador ou nº','diarias-search'),search=make('input');search.id='diariasSearch';search.type='search';search.placeholder='Nome ou número da contratação';search.maxLength=150;search.value=query;searchLabel.append(search);
  const error=make('p',undefined,'diarias-filter-error');error.id='diariasPeriodError';error.role='alert';error.hidden=true;
  const start=dateField('De','diariasStart',period.start,error.id),end=dateField('Até','diariasEnd',period.end,error.id);
  const dates=make('fieldset',undefined,'diarias-period');
  const range=make('div',undefined,'diarias-date-range');range.append(start.field,end.field);
  dates.append(make('legend','Período do serviço'),range);
  const depotLabel=make('label','Depósito','diarias-depot'),select=make('select');select.id='diariasDepot';for(const d of catalog.depositos||[]){const option=make('option',d.Nome);option.value=String(d.DepositoId);select.append(option);}select.value=depot;depotLabel.append(select);
  const submit=make('button','Atualizar','diarias-refresh');submit.type='submit';
  const chosen=()=>({start:start.input.value,end:end.input.value});
  function updateButton(){
   const changed=!samePeriod(chosen(),period);
   submit.textContent=changed?'Aplicar período':'Atualizar';
   submit.disabled=loading&&!changed;
  }
  function clearError(){
   error.hidden=true;error.textContent='';
   start.input.removeAttribute('aria-invalid');end.input.removeAttribute('aria-invalid');
  }
  function applyPeriod(next){
   clearError();
   if(!samePeriod(next,period))openDays.clear();
   period=next;
   loadRows();
  }
  const shortcuts=make('div',undefined,'diarias-shortcuts');
  shortcuts.setAttribute('role','group');shortcuts.setAttribute('aria-label','Atalhos de período');
  for(const [label,getPeriod]of [['Hoje',()=>singleDay(today())],['Esta semana',()=>weekPeriod(today(),0)],['Semana passada',()=>weekPeriod(today(),1)]]){
   shortcuts.append(btn(label,()=>{
    const next=getPeriod();start.input.value=next.start;end.input.value=next.end;applyPeriod(next);
   },'diarias-shortcut'));
  }
  form.append(searchLabel,dates,depotLabel,submit,shortcuts,error);
  search.oninput=()=>{query=search.value;renderResults();};
  for(const input of [start.input,end.input]){
   input.oninput=()=>{clearError();updateButton();};
  }
  select.onchange=()=>{depot=select.value;openDays.clear();loadRows();};
  form.onsubmit=event=>{
   event.preventDefault();
   if(submit.disabled)return;
   const next=chosen();
   const invalid=[start.input,end.input].find(input=>!input.validity.valid);
   if(!invalid&&next.start<=next.end){applyPeriod(next);return;}
   const field=invalid||end.input;
   error.hidden=false;
   error.textContent=invalid?'Informe datas válidas para o período.':'A data final deve ser igual ou posterior à inicial.';
   field.setAttribute('aria-invalid','true');field.focus();
  };
  return {form,updateButton};
 }
 async function loadRows(){
  if(host.hidden||!view||!allowed())return;
  const current=++epoch;
  const params=new URLSearchParams({depositoId:depot});
  if(period.start===period.end)params.set('dataServico',period.start);
  else{params.set('inicio',period.start);params.set('fim',period.end);}
  rows=[];loading=true;loadError=false;status.textContent='Consultando diárias…';view.updateButton();renderResults();
  try{
   if(!depot){loadError=true;status.textContent='Nenhum depósito disponível para seu acesso.';return;}
   const loaded=[],cursors=new Set();let cursor;
   do{
    if(cursor)params.set('antes',cursor);
    const data=await api('/api/pc04/contratacoes?'+params);
    if(current!==epoch)return;
    if(!Array.isArray(data.registros))throw Error('Lista indisponível.');
    loaded.push(...data.registros);cursor=data.proximaPagina;
    if(cursor){
     if(cursors.has(String(cursor)))throw Error('Paginação indisponível. Atualize a consulta.');
     cursors.add(String(cursor));
    }
   }while(cursor);
   rows=loaded;status.textContent='';
  }catch(e){if(current===epoch){rows=[];loadError=true;status.textContent='Não foi possível carregar as diárias. '+e.message;}}
  finally{if(current===epoch){loading=false;view.updateButton();renderResults();}}
 }
 async function load(){
  reset();if(host.hidden||!allowed())return;
  status.textContent='Consultando depósitos…';const current=epoch;
  try{
   const catalog=await api('/api/pc04/catalogo');
   if(current!==epoch)return;
   if(!catalog.podeOperar){status.textContent='Seu acesso não permite operar Diárias.';return;}
   const depots=catalog.depositos||[];
   if(!depots.some(d=>String(d.DepositoId)===depot)){depot=String(depots[0]?.DepositoId||'');openDays.clear();}
   const surface=make('section',undefined,'diarias-surface'),results=make('div');
   const {form,updateButton}=filtersFor(catalog);
   view={results,updateButton};surface.append(form,results);content.append(surface);
   await loadRows();
  }catch(e){if(current===epoch)status.textContent='Não foi possível carregar as diárias. '+e.message;}
 }
 window.addEventListener('jetta:diarias',load);window.addEventListener('jetta:auth',()=>{reset();period=singleDay(today());depot='';query='';openDays.clear();});new MutationObserver(()=>{if(host.hidden)reset();}).observe(host,{attributes:true,attributeFilter:['hidden']});
})();
