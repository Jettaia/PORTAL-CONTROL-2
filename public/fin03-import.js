(()=>{
 const root=document.getElementById('fin01Page'),existing=document.getElementById('fin02BatchStart');if(!root||!existing)return;
 const base='/api/financeiro/recibos/importacao';
 const messages={PREVIA_EXPIRADA:'A prévia expirou. Importe o PDF novamente.',PREVIA_INVALIDA:'A prévia está indisponível. Importe o PDF novamente.',PREVIA_DE_OUTRO_USUARIO:'Importe o PDF novamente com o usuário conectado.',PERMISSAO_NEGADA:'Seu perfil não permite confirmar pagamentos.',MFA_RECENTE_OBRIGATORIO:'Valide a autenticação para continuar.',RECIBO_ORIGEM_DIVERGENTE:'A contratação mudou ou o recibo não corresponde à contratação. Confira o vínculo.',PAGAMENTO_JA_CONFIRMADO:'Esta contratação já está paga.',REGISTRO_ALTERADO_ATUALIZE:'O pagamento mudou. Importe o PDF novamente.',PDF_INVALIDO:'Não foi possível ler este PDF. Confira o arquivo.',PAGINAS_INVALIDAS:'A seleção contém páginas inválidas. Importe o PDF novamente.'};
 Object.assign(messages,{IMPORTACAO_OCUPADA:'Há uma importação em processamento. Aguarde e tente novamente.',PDF_TEMPO_LIMITE:'A análise excedeu o tempo limite. Divida o PDF em arquivos menores e tente novamente.',PDF_LIMITE_100_PAGINAS:'A seleção ultrapassa 100 páginas. Importe menos páginas por vez.',PDF_IMAGENS_MUITO_GRANDES:'As imagens da seleção são grandes demais. Importe menos páginas ou reduza a resolução da digitalização.',ARQUIVO_LIMITE_5MB:'O recibo separado excede 5 MiB. Reduza a resolução do PDF e importe novamente.',PAGINA_DUPLICADA:'Há páginas repetidas ou já confirmadas. Confira a seleção.',CONTRATACAO_DUPLICADA:'Selecione apenas um recibo por contratação.',VINCULO_INVALIDO:'O vínculo mudou. Importe o PDF novamente e confira as páginas antes de confirmar.',PDF_IMAGEM_LIMITE:'O PDF contém uma imagem com resolução muito alta. Digitalize novamente com resolução menor (por exemplo, 300 dpi).',PDF_LIMITE_50_MIB:'Os arquivos ultrapassam 50 MiB no total. Selecione menos PDFs por vez.',PAGINAS_DE_ARQUIVOS_DIFERENTES:'Confira as páginas do recibo em um único PDF.'});
 const states={PRONTO:'Pronto para conferir',PAGO:'Pago',SEM_RECIBO:'Contratação sem recibo emitido',NAO_IDENTIFICADO:'Não identificado',DIVERGENTE:'Conferir divergência',FALHA:'Falha na confirmação'};
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn,secondary=false)=>{const b=el('button',text,secondary?'secondary':undefined);b.type='button';b.addEventListener('click',fn);return b;};
 const start=button('Importar recibos assinados',showUpload,true);start.id='fin03ImportStart';start.hidden=existing.hidden;existing.after(start);
 const panel=el('section',undefined,'fin03-import');panel.id='fin03Import';panel.setAttribute('aria-label','Importação de recibos assinados');document.getElementById('fin02Batch').after(panel);
 let preview=null,items=[],selected=new Set(),busy=false,revision=0,controller=new AbortController(),feedback,confirm,viewer;
 const errorText=code=>messages[code]||'Não foi possível concluir a operação. Confira os dados e tente novamente.';
 new MutationObserver(()=>start.hidden=existing.hidden).observe(existing,{attributes:true,attributeFilter:['hidden']});
 async function api(path,method='POST',body){const response=await fetch(base+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json','x-jetta-request':'web'},...(body?{body:JSON.stringify(body)}:{})});const data=await response.json();if(!response.ok){const error=Error((data.arquivo?data.arquivo+'. ':'')+errorText(data.erro));error.code=data.erro;throw error;}return data;}
 function controls(){
  start.disabled=busy;panel.querySelectorAll('button,input').forEach(n=>n.disabled=busy);
  const selectedContracts=new Set([...selected].map(item=>item.contratacaoId));
  for(const check of panel.querySelectorAll('.fin03-import-select'))check.disabled=busy||(!check.checked&&selectedContracts.has(check.dataset.contratacaoId));
  if(confirm)confirm.disabled=busy||!preview||!selected.size;
 }
 function reset(){revision++;controller.abort();controller=new AbortController();preview=null;items=[];selected.clear();busy=false;confirm=null;viewer=null;feedback=null;panel.replaceChildren();start.disabled=false;}
 async function discard(){if(busy)return;const token=preview;reset();if(token)try{await api('/'+encodeURIComponent(token),'DELETE');}catch{/* Expired drafts have no financial effect. */}}
 function input(labelText,type='text'){const label=el('label',labelText),field=el('input');field.type=type;label.append(field);return {label,field};}
 function showUpload(){if(busy||start.hidden)return;const token=preview;reset();if(token)api('/'+encodeURIComponent(token),'DELETE').catch(()=>{});
  panel.append(el('h3','Importar recibos assinados'),el('p','Selecione um ou mais PDFs com os recibos assinados.','fin01-period'));
  const form=el('form',undefined,'fin03-import-upload'),file=input('PDFs com recibos assinados','file');file.field.accept='application/pdf,.pdf';file.field.required=true;file.field.multiple=true;
  const submit=el('button','Analisar arquivos');submit.type='submit';const actions=el('div',undefined,'fin01-actions');actions.append(submit,button('Cancelar importação',discard,true));form.append(file.label,el('p','Até 50 MiB e 100 páginas no total por importação.','fin01-period'),actions);feedback=el('p');feedback.setAttribute('role','status');panel.append(form,feedback);
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(busy)return;
   const files=Array.from(file.field.files);if(!files.length)return;
   const invalid=files.find(chosen=>!chosen.name.toLowerCase().endsWith('.pdf')||!chosen.size);
   if(invalid){feedback.textContent=invalid.name+'. Escolha um PDF válido.';return;}
   if(files.length>100){feedback.textContent=errorText('PDF_LIMITE_100_PAGINAS');return;}
   if(files.reduce((size,chosen)=>size+chosen.size,0)>50*1024*1024){feedback.textContent=errorText('PDF_LIMITE_50_MIB');return;}
   const stamp=revision;busy=true;controls();feedback.textContent='Analisando páginas e identificando recibos…';
   try{
    const arquivos=[];
    for(const chosen of files){
     const content=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Não foi possível ler '+chosen.name+'.'));reader.readAsDataURL(chosen);});
     if(stamp!==revision)return;
     arquivos.push({nome:chosen.name,tipo:'application/pdf',conteudoBase64:content});
    }
    const data=await api('/previa','POST',arquivos.length===1?{arquivo:arquivos[0]}:{arquivos});if(stamp!==revision)return;
    preview=data.previa;items=[];
    for(const page of data.paginas){
     const paginaArquivo=page.paginaArquivo??page.pagina;
     const group=page.contratacaoId&&items.find(i=>i.arquivoIndice===page.arquivoIndice&&i.contratacaoId===page.contratacaoId&&i.reciboId===page.reciboId&&i.estado===page.estado);
     if(group){group.paginas.push(page.pagina);group.paginasArquivo.push(paginaArquivo);}
     else items.push({...page,paginas:[page.pagina],paginasArquivo:[paginaArquivo]});
    }
    selected.clear();busy=false;render();
   }
   catch(error){if(stamp===revision&&error.name!=='AbortError')feedback.textContent=error.message;}
   finally{if(stamp===revision){busy=false;controls();}}
  });file.field.focus();
 }
 function render(summary){
  panel.replaceChildren(el('h3','Conferir recibos assinados'),el('p','Abra as páginas e confira assinatura, contratação, depósito e valor. Marque somente os pagamentos conferidos.','fin01-period'));
  feedback=el('p',summary||'A identificação automática sugere vínculos; a conferência do recibo assinado é sua responsabilidade.');feedback.setAttribute('role','status');panel.append(feedback);
  const list=el('div',undefined,'fin03-import-list');
  for(const item of items){const row=el('article',undefined,'fin03-import-item');row.dataset.pages=item.paginas.join(',');const heading=el('div',undefined,'fin03-import-item-heading');heading.append(el('h4','Páginas '+item.paginasArquivo.join(', ')),el('span',states[item.estado]||'Conferir vínculo','fin01-badge'+(item.estado==='PAGO'?' fin01-badge--pago':'')));row.append(heading);
   const dl=el('dl');if(item.arquivoNome)dl.append(el('dt','Arquivo'),el('dd',item.arquivoNome));for(const [name,value] of [['Contratação',item.numero||'Não identificada'],['Depósito',item.deposito||'—'],['Prestador',item.prestador||'—'],['Valor',item.valor?'R$ '+String(item.valor).replace('.',','):'—']])dl.append(el('dt',name),el('dd',value));row.append(dl);
   if(item.motivo||item.erro)row.append(el('p',item.erro?errorText(item.erro):item.motivo));
   const actions=el('div',undefined,'fin01-actions');actions.append(button('Conferir páginas '+item.paginasArquivo.join(', '),()=>showPages(item),true));
   if(['PRONTO','FALHA'].includes(item.estado)&&item.contratacaoId){const label=el('label',undefined,'fin03-import-check'),check=el('input');check.type='checkbox';check.className='fin03-import-select';check.dataset.contratacaoId=item.contratacaoId;check.checked=selected.has(item);check.addEventListener('change',()=>{if(check.checked)selected.add(item);else selected.delete(item);controls();});label.append(check,el('span','Conferi o recibo assinado da contratação '+item.numero));row.append(label);}
   row.append(actions);list.append(row);
  }panel.append(list);
  const actions=el('div',undefined,'fin01-actions');confirm=button('Confirmar pagamentos selecionados',confirmSelected);actions.append(confirm,button('Descartar importação',discard,true));panel.append(actions);viewer=el('section');viewer.id='fin03ImportViewer';viewer.setAttribute('aria-label','Páginas para conferência');panel.append(viewer);controls();
 }
 function showPages(item){
  viewer.replaceChildren(el('h4','Conferência das páginas '+item.paginasArquivo.join(', ')),button('Fechar conferência',()=>viewer.replaceChildren(),true));
  if(item.arquivoNome)viewer.append(el('p',item.arquivoNome));
  for(const [index,page] of item.paginas.entries()){
   const paginaArquivo=item.paginasArquivo[index],image=el('img');
   image.src=base+'/'+encodeURIComponent(preview)+'/paginas/'+page;image.alt='Página '+paginaArquivo+' do '+(item.arquivoNome||'PDF importado');
   image.addEventListener('error',()=>{image.replaceWith(el('p','Não foi possível exibir a página '+paginaArquivo+'. A prévia pode ter expirado; importe os arquivos novamente.'));});viewer.append(image);
  }
  viewer.scrollIntoView({block:'start',behavior:'instant'});
 }
 function handleError(error,stamp){if(stamp!==revision||error.name==='AbortError')return;feedback.textContent=error.message;if(['PREVIA_EXPIRADA','PREVIA_INVALIDA','PREVIA_DE_OUTRO_USUARIO'].includes(error.code)){preview=null;selected.clear();panel.querySelectorAll('.fin03-import-select').forEach(n=>n.checked=false);}}
 async function confirmSelected(){if(busy||!preview||!selected.size)return;const stamp=revision,chosen=[...selected];busy=true;controls();feedback.textContent='Confirmando pagamentos selecionados…';
  try{
   const data=await api('/confirmar','POST',{previa:preview,itens:chosen.map(i=>({paginas:i.paginas,contratacaoId:i.contratacaoId,reciboId:i.reciboId,baixaAnteriorId:i.baixaAnteriorId??null}))});if(stamp!==revision)return;
   for(const result of data.resultados){
    for(const item of items.filter(i=>String(i.contratacaoId)===String(result.contratacaoId))){
     if(result.estado==='PAGO'||item.paginas.join(',')===result.paginas.join(',')){item.estado=result.estado;item.erro=result.erro;}
    }
   }
   selected.clear();busy=false;render(data.pagos+' pagamento'+(data.pagos===1?' confirmado':'s confirmados')+'; '+data.falhas+' falha'+(data.falhas===1?'':'s')+'.');window.dispatchEvent(new Event('jetta:fin01'));
  }
  catch(error){handleError(error,stamp);}finally{if(stamp===revision){busy=false;controls();}}
 }
 window.addEventListener('jetta:auth',()=>{reset();start.hidden=true;});
})();
