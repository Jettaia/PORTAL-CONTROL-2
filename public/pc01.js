(()=>{
 const $=id=>document.getElementById(id),panel=$('pc01Panel'),form=$('pc01Form');
 if(!panel||!form)return;
 $('pc01Users').setAttribute('role','region');
 $('pc01Users').setAttribute('aria-label','Usuários cadastrados');
 let epoch=0,editing=null,users=[],busy=false,enabled=false,passwordBusy=false,approving=null,branchCatalog=[],situation='';
 const roleNames={ADMIN:'ADM',DIRETOR:'Diretor',COORDENADOR:'Coordenador',GESTOR:'Gestor',FINANCEIRO:'Financeiro'};
 panel.classList.add('pc01-table-layout');panel.querySelector('.panel-title')?.remove();
 const toolbar=document.createElement('div');toolbar.className='pc01-toolbar';toolbar.innerHTML='<button id="pc01RequestsOpen" type="button">Solicitações <span id="pc01RequestsCount">0</span></button><div><button id="pc01New" type="button">＋ Novo usuário</button></div>';panel.prepend(toolbar);toolbar.lastElementChild.prepend($('pc01Reload'));$('pc01Reload').textContent='Atualizar';
 const surface=document.createElement('div');surface.className='pc01-surface';surface.innerHTML='<div class="pc01-tools"><div id="pc01StatusFilters" class="pc01-status-tabs" role="group" aria-label="Filtrar situação"></div><div class="pc01-filters"><select id="pc01RoleFilter" aria-label="Filtrar função"><option value="">Todas as funções</option><option value="ADMIN">ADM</option><option value="DIRETOR">Diretor</option><option value="COORDENADOR">Coordenador</option><option value="GESTOR">Gestor</option><option value="FINANCEIRO">Financeiro</option></select><input id="pc01Search" type="search" aria-label="Buscar usuário" placeholder="Nome ou e-mail…" autocomplete="off"></div></div>';surface.append($('pc01Users'));panel.append(surface);
 function createDialog(id,title,body,closeId){const d=document.createElement('dialog');d.id=id;d.className='pc01-dialog';const head=document.createElement('div');head.className='pc01-dialog-head';const close=document.createElement('button');close.id=closeId;close.type='button';close.textContent='×';close.setAttribute('aria-label','Fechar');head.append(title,close);d.setAttribute('aria-labelledby',title.id);d.append(head,body);panel.append(d);return d;}
 const accountDialog=createDialog('pc01AccountDialog',$('pc01Title'),$('pc01AccountEditor'),'pc01AccountClose');
 const requestsDialog=createDialog('pc01RequestsDialog',$('pc01RequestsTitle'),$('pc01RequestsSection'),'pc01RequestsClose');
 const passwordTitle=document.createElement('h2');passwordTitle.id='pc01PasswordDialogTitle';passwordTitle.textContent='Segurança';const passwordSlot=document.createElement('div');const passwordDialog=createDialog('pc01PasswordDialog',passwordTitle,passwordSlot,'pc01PasswordDialogClose');
 const securityActions=document.createElement('div');securityActions.className='pc01-security-actions pc01-wide';securityActions.innerHTML='<button id="pc01PasswordOpen" type="button" hidden>Alterar senha ↗</button><button id="pc01Delete" type="button" hidden>Excluir conta</button>';form.insertBefore(securityActions,form.lastElementChild);
 form.lastElementChild.append($('pc01Save'));
 function placeMessage(){const d=[passwordDialog,accountDialog,requestsDialog].find(d=>d.open);if(d)d.insertBefore($('pc01Msg'),d.children[1]);else panel.insertBefore($('pc01Msg'),surface);}
 function showDialog(d){d.showModal();placeMessage();}
 for(const d of [accountDialog,requestsDialog,passwordDialog])d.addEventListener('close',placeMessage);
 const messages={AUTOEXCLUSAO_NEGADA:'Você não pode excluir a própria conta.',USUARIO_INDISPONIVEL:'Esta conta não está mais disponível. Atualize a lista.',SOLICITACAO_JA_DECIDIDA:'Esta solicitação já foi analisada. Atualize a lista.',SOLICITACAO_DIVERGENTE:'Os dados da solicitação mudaram. Atualize a lista.',OPERACAO_OCUPADA:'Outra operação está em andamento. Tente novamente.',EMAIL_DUPLICADO:'Este e-mail já está cadastrado.',ULTIMO_ADM_ATIVO:'Mantenha pelo menos um ADM ativo.',MFA_RECENTE_OBRIGATORIO:'Valide o MFA de ação no painel de segurança e tente novamente.',CONTA_SEM_CREDENCIAL:'A conta precisa concluir a ativação pelo convite existente.',DEPOSITO_INDISPONIVEL:'Um depósito foi desativado. Atualize a lista.',UTILIZE_ADMINISTRACAO_PC01:'Utilize a administração de usuários.'};
 const text=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 async function api(url,method,body){const r=await (window.jettaProtectedFetch||fetch)(url,{credentials:'same-origin',...(method?{method,headers:{'Content-Type':'application/json','x-jetta-request':'web'},body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Object.assign(Error(messages[data.erro]||data.erro||'Não foi possível concluir a operação.'),{code:data.erro});return data;}
 function clear(){window.dispatchEvent(new Event('jetta:account-edit-cleared'));for(const d of [passwordDialog,accountDialog,requestsDialog])d.close();editing=null;approving=null;form.reset();$('pc01Nome').readOnly=false;$('pc01Email').readOnly=false;$('pc01Ativo').disabled=false;$('pc01Password').required=true;$('pc01PasswordRow').hidden=false;$('pc01Title').textContent='Novo usuário';$('pc01Save').textContent='Criar conta';$('pc01PasswordOpen').hidden=$('pc01Delete').hidden=true;placeMessage();}
 function roles(u){const values=JSON.parse(u.FuncoesJson||'[]').map(r=>r.Codigo.replace('PC01_',''));return values.length?values:[u.Perfil];}
 function selectedBranches(u){return JSON.parse(u.DepositosJson||'[]').map(r=>String(r.DepositoId));}
 function edit(u){if(busy||passwordBusy)return;clear();editing=String(u.UsuarioId);$('pc01Title').textContent='Editar usuário';$('pc01Save').textContent='Salvar alterações';$('pc01Nome').value=u.Nome;$('pc01Email').value=u.Email;$('pc01Ativo').checked=u.Ativo===true||Number(u.Ativo)===1;$('pc01Password').required=false;$('pc01PasswordRow').hidden=true;for(const input of form.querySelectorAll('[name=funcao]'))input.checked=roles(u).includes(input.value);for(const input of form.querySelectorAll('[name=deposito]'))input.checked=selectedBranches(u).includes(input.value);$('pc01PasswordOpen').hidden=$('pc01Delete').hidden=false;$('pc01Delete').dataset.own=String(editing===String(window.jettaAccount?.id));$('pc01Delete').disabled=$('pc01Delete').dataset.own==='true';$('pc01Msg').textContent='';showDialog(accountDialog);$('pc01Nome').focus();}
 function renderUsers(){
  const q=$('pc01Search').value.trim().toLocaleLowerCase('pt-BR'),role=$('pc01RoleFilter').value;const filtered=users.filter(u=>(!q||u.Nome.toLocaleLowerCase('pt-BR').includes(q)||u.Email.toLocaleLowerCase('pt-BR').includes(q))&&(!situation||(u.Ativo===true||Number(u.Ativo)===1)===(situation==='1'))&&(!role||roles(u).includes(role)));
  const tabs=document.createDocumentFragment();for(const [value,label]of [['','Todos'],['1','Ativos'],['0','Inativos']]){const b=text('button',label+' '+users.filter(u=>!value||(u.Ativo===true||Number(u.Ativo)===1)===(value==='1')).length);b.type='button';b.dataset.pc01Situation=value;b.setAttribute('aria-pressed',String(situation===value));b.disabled=busy||passwordBusy;b.onclick=()=>{situation=value;renderUsers();};tabs.append(b);}$('pc01StatusFilters').replaceChildren(tabs);
  const table=document.createElement('table'),head=document.createElement('thead'),headRow=document.createElement('tr'),body=document.createElement('tbody');for(const label of ['Usuário','Funções','Depósitos','Situação',''])headRow.append(text('th',label));head.append(headRow);table.append(head,body);
  for(const u of filtered){const row=document.createElement('tr'),identity=document.createElement('td');identity.append(text('strong',u.Nome),text('small',u.Email));row.append(identity);
   const functions=text('td',''),tags=text('div','');tags.className='pc01-tags';for(const r of roles(u)){const tag=text('span',roleNames[r]||r);tag.className='pc01-role'+(r==='ADMIN'?' admin':'');tags.append(tag);}functions.append(tags);row.append(functions);
   const depots=text('td',''),links=text('div','');links.className='pc01-tags';for(const id of selectedBranches(u)){const branch=branchCatalog.find(d=>String(d.DepositoId)===id);const tag=text('span',branch?.Nome||'Depósito '+id);tag.className='pc01-depot-tag';tag.title=branch?.CentroCusto||'';links.append(tag);}if(!links.childElementCount)links.append(text('span','—'));depots.append(links);row.append(depots);
   const state=text('td',''),badge=text('span',(u.Ativo===true||Number(u.Ativo)===1)?'● Ativo':'● Inativo');badge.className='pc01-state '+((u.Ativo===true||Number(u.Ativo)===1)?'on':'off');state.append(badge);row.append(state);
   const actions=text('td',''),button=text('button','Editar ↗');button.type='button';button.className='pc01-edit';button.setAttribute('aria-label','Editar '+u.Nome);button.disabled=busy||passwordBusy;button.onclick=()=>edit(u);actions.append(button);row.append(actions);body.append(row);
  }
  $('pc01Users').replaceChildren(table);if(!filtered.length)$('pc01Users').append(text('p','Nenhuma conta encontrada.'));
 }
 async function load(){const revision=epoch;busy=true;for(const c of panel.querySelectorAll('button,input,select'))c.disabled=true;$('pc01Msg').textContent='Carregando contas…';try{const data=await api('/api/pc01/usuarios');if(revision!==epoch||!enabled)return;users=data.usuarios;
  await loadRequests(revision);if(revision!==epoch||!enabled)return;
  branchCatalog=data.depositos;$('pc01Branches').replaceChildren();for(const branch of branchCatalog){const label=text('label',''),caption=text('span',branch.Nome);if(branch.CentroCusto)caption.append(text('small',branch.CentroCusto));label.append(caption);label.className='pc01-check';const input=document.createElement('input');input.type='checkbox';input.name='deposito';input.value=String(branch.DepositoId);input.disabled=!(branch.Ativo===true||Number(branch.Ativo)===1);label.dataset.inactive=String(input.disabled);label.prepend(input);$('pc01Branches').append(label);}
  if(!data.depositos.length)$('pc01Branches').append(text('p','Nenhum depósito cadastrado. Cadastre um depósito antes de vincular usuários.'));
  renderUsers();$('pc01Msg').textContent=users.length?'':'Nenhuma conta encontrada.';
 }catch(e){if(revision===epoch)$('pc01Msg').textContent=e.message;}finally{if(revision===epoch){busy=false;restoreControls();}}}
 async function removeAccount(u){
  if(busy||passwordBusy||!enabled||String(u.UsuarioId)===String(window.jettaAccount?.id))return;
  if(!confirm('Excluir a conta de '+u.Nome+' ('+u.Email+')? O acesso será encerrado e a conta sairá da lista. O histórico será preservado e o e-mail continuará reservado.'))return;
  const revision=epoch;busy=true;for(const c of panel.querySelectorAll('button,input'))c.disabled=true;$('pc01Msg').textContent='Excluindo conta…';
  try{await api('/api/pc01/usuarios/'+u.UsuarioId,'DELETE',{});if(revision!==epoch)return;clear();await load();if(revision===epoch)$('pc01Msg').textContent='Conta excluída. O histórico foi preservado.';}
  catch(e){if(revision===epoch)$('pc01Msg').textContent=e.code==='ADMINISTRACAO_INDISPONIVEL'?'Não foi possível excluir a conta. Tente novamente.':e.message;}
  finally{if(revision===epoch){busy=false;restoreControls();}}
 }
 function approve(r){if(busy||passwordBusy)return;clear();approving=String(r.SolicitacaoId);$('pc01Title').textContent='Aprovar solicitação';$('pc01Save').textContent='Aprovar e criar conta';$('pc01Nome').value=r.Nome;$('pc01Email').value=r.Email;$('pc01Nome').readOnly=true;$('pc01Email').readOnly=true;$('pc01Ativo').checked=true;$('pc01Ativo').disabled=true;showDialog(accountDialog);$('pc01Password').focus();}
 async function loadRequests(revision){
  try{const data=await api('/api/pc01/solicitacoes');if(revision!==epoch||!enabled)return;
   const rows=data.solicitacoes||[],host=$('pc01Requests');host.replaceChildren();$('pc01RequestsCount').textContent=String(rows.length);$('pc01RequestsMsg').textContent=rows.length?'':'Nenhuma solicitação pendente.';
   for(const r of rows){const card=text('article','');card.className='pc01-request';const info=text('div','');info.append(text('strong',r.Nome),text('p',r.Email));const actions=text('div','');actions.className='pc01-actions';
    const yes=text('button','Aprovar'),no=text('button','Recusar');yes.type=no.type='button';yes.setAttribute('aria-label','Aprovar '+r.Nome);no.setAttribute('aria-label','Recusar '+r.Nome);no.className='secondary';yes.onclick=()=>approve(r);
    no.onclick=async()=>{if(busy||passwordBusy||!enabled||!confirm('Recusar a solicitação de '+r.Nome+'?'))return;const rev=epoch;busy=true;for(const b of panel.querySelectorAll('button,input'))b.disabled=true;try{await api('/api/pc01/solicitacoes/'+r.SolicitacaoId+'/recusar','POST',{});if(rev!==epoch)return;clear();await load();if(rev===epoch)$('pc01Msg').textContent='Solicitação recusada.';}catch(e){if(rev===epoch)$('pc01Msg').textContent=e.message;}finally{if(rev===epoch){busy=false;restoreControls();}}};
    actions.append(yes,no);card.append(info,actions);host.append(card);
   }
  }catch(e){if(revision===epoch){$('pc01Requests').replaceChildren();$('pc01RequestsMsg').textContent='Não foi possível carregar as solicitações. Atualize as contas para tentar novamente.';}}
 }
 function restoreControls(){for(const c of panel.querySelectorAll('button,input,select'))c.disabled=false;for(const i of form.querySelectorAll('[name=deposito]'))if(i.closest('label')?.dataset.inactive==='true')i.disabled=true;if(approving)$('pc01Ativo').disabled=true;for(const b of panel.querySelectorAll('[data-own=true]'))b.disabled=true;}
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy||passwordBusy||!enabled)return;const funcoes=[...form.querySelectorAll('[name=funcao]:checked')].map(i=>i.value);if(!funcoes.length){$('pc01Msg').textContent='Selecione pelo menos uma função.';return;}
  const revision=epoch,target=editing,requestId=approving,body={nome:$('pc01Nome').value,email:$('pc01Email').value,ativo:$('pc01Ativo').checked,funcoes,depositos:[...form.querySelectorAll('[name=deposito]:checked')].map(i=>Number(i.value)),...(!target?{senha:$('pc01Password').value}:{})};
  busy=true;for(const control of panel.querySelectorAll('button,input'))control.disabled=true;$('pc01Msg').textContent='Salvando conta…';
  try{await api(requestId?'/api/pc01/solicitacoes/'+requestId+'/aprovar':'/api/pc01/usuarios'+(target?'/'+target:''),target?'PUT':'POST',body);if(revision!==epoch)return;clear();if(target===String(window.jettaAccount?.id)){window.dispatchEvent(new Event('jetta:pc01-session-revoked'));return;}await load();if(revision===epoch)$('pc01Msg').textContent=requestId?'Acesso aprovado. Informe a senha inicial ao usuário.':'Conta salva. As sessões anteriores foram encerradas.';
  }catch(x){if(revision===epoch)$('pc01Msg').textContent=x.message;}finally{if(revision===epoch){$('pc01Password').value='';busy=false;restoreControls();}}
 });
 $('pc01Cancel').onclick=()=>{if(!busy&&!passwordBusy){clear();$('pc01Msg').textContent='';}};$('pc01Reload').onclick=()=>{if(!busy&&!passwordBusy){clear();load();}};
 $('pc01Search').oninput=()=>{if(enabled&&!busy&&!passwordBusy)renderUsers();};$('pc01RoleFilter').onchange=()=>{if(enabled&&!busy&&!passwordBusy)renderUsers();};
 $('pc01New').onclick=()=>{if(!enabled||busy||passwordBusy)return;clear();$('pc01Msg').textContent='';showDialog(accountDialog);$('pc01Nome').focus();};
 $('pc01RequestsOpen').onclick=()=>{if(!enabled||busy||passwordBusy)return;$('pc01Msg').textContent='';showDialog(requestsDialog);};
 $('pc01Delete').onclick=()=>{const u=users.find(u=>String(u.UsuarioId)===editing);if(u)removeAccount(u);};
 $('pc01PasswordOpen').onclick=()=>{if(!enabled||busy||passwordBusy||!editing)return;const u=users.find(u=>String(u.UsuarioId)===editing);if(!u)return;window.dispatchEvent(new CustomEvent('jetta:password-reset',{detail:{id:u.UsuarioId,nome:u.Nome}}));passwordSlot.append($('pc01PasswordPanel'));showDialog(passwordDialog);$('pc01NewPassword').focus();};
 $('pc01AccountClose').onclick=()=>{if(!busy&&!passwordBusy){clear();$('pc01Msg').textContent='';}};
 $('pc01RequestsClose').onclick=()=>{if(!busy&&!passwordBusy)requestsDialog.close();};
 $('pc01PasswordDialogClose').onclick=()=>{if(!busy&&!passwordBusy){passwordDialog.close();window.dispatchEvent(new Event('jetta:account-edit-cleared'));}};
 for(const [d,close]of [[accountDialog,'pc01AccountClose'],[requestsDialog,'pc01RequestsClose'],[passwordDialog,'pc01PasswordDialogClose']])d.addEventListener('cancel',e=>{e.preventDefault();$(close).click();});
 new MutationObserver(()=>{if($('pc01PasswordPanel').hidden&&passwordDialog.open&&!passwordBusy)passwordDialog.close();}).observe($('pc01PasswordPanel'),{attributes:true,attributeFilter:['hidden']});
 new MutationObserver(()=>{if($('usersPage').hidden){epoch++;busy=false;clear();restoreControls();}}).observe($('usersPage'),{attributes:true,attributeFilter:['hidden']});
 window.addEventListener('jetta:b24c',e=>{if(enabled&&e.detail==='usuarios'&&!busy&&!passwordBusy){clear();load();}});
 window.addEventListener('jetta:password-busy',e=>{passwordBusy=e.detail;});
 function onAuth(account){epoch++;busy=false;enabled=!!account?.pc01&&account.perfil==='ADMIN';panel.hidden=!enabled;$('pc01Legacy').hidden=!!account?.pc01;clear();users=[];branchCatalog=[];situation='';$('pc01Search').value='';$('pc01RoleFilter').value='';$('pc01StatusFilters').replaceChildren();$('pc01RequestsCount').textContent='0';$('pc01Users').replaceChildren();$('pc01Requests').replaceChildren();$('pc01RequestsMsg').textContent='';$('pc01Branches').replaceChildren();$('pc01Msg').textContent='';restoreControls();
  const buttons=document.querySelectorAll('[data-page]:not([data-finance-menu] [data-page])');
  if(!account?.pc01)for(const button of buttons)button.hidden=button.dataset.page==='tablets'&&!(account?.pc05&&[account?.perfil,...(account?.funcoes||[])].some(r=>['ADMIN','DIRETOR','COORDENADOR','GESTOR'].includes(r)));
  if(account?.pc01){for(const button of buttons){const page=button.dataset.page,admin=account.perfil==='ADMIN';button.hidden=page==='tablets'?!(account.pc05&&[account.perfil,...(account.funcoes||[])].some(r=>['ADMIN','DIRETOR','COORDENADOR','GESTOR'].includes(r))):['perfis','diagnostico'].includes(page)?!admin:false;}}
  if(enabled&&!$('usersPage').hidden)load();
 }
 window.addEventListener('jetta:auth',e=>onAuth(e.detail));
 if(window.jettaAccount)onAuth(window.jettaAccount);
})();
