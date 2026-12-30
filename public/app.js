let authRevision=0;
const $=id=>document.getElementById(id);
const avatarInitials=name=>{const parts=String(name||'').trim().split(/\s+/).filter(Boolean);if(!parts.length)return '?';const first=Array.from(parts[0]);return parts.length===1?first[0].toLocaleUpperCase('pt-BR')+(first[1]||'').toLocaleLowerCase('pt-BR'):(first[0]+Array.from(parts.at(-1))[0]).toLocaleUpperCase('pt-BR');};
const show=(isLogged,user)=>{const avatar=document.querySelector('.profile-dot');if(avatar)avatar.textContent=avatarInitials(isLogged?user?.nome:null);window.jettaAccount=isLogged?user:null;window.dispatchEvent(new CustomEvent('jetta:auth',{detail:window.jettaAccount}));$('loginBox').hidden=isLogged;$('logout').hidden=!isLogged;const rp=document.getElementById('rbacPanel');if(rp)rp.hidden=!(isLogged&&user?.perfil==='ADMIN');$('dashboard').hidden=!isLogged;if(user){$('who').textContent=user.nome;$('role').textContent=user.perfil;$('diagPanel').hidden=user.perfil!=='ADMIN';if($('loadDeposits'))$('loadDeposits').hidden=!['ADMIN','DIRETOR','COORDENADOR','GESTOR'].includes(user.perfil);}};
function loginRateLimitMessage(retryAfter){
 const message='Muitas solicitações.';
 const seconds=/^\d+$/.test(retryAfter)?Number(retryAfter):Math.ceil((Date.parse(retryAfter)-Date.now())/1000);
 if(!Number.isSafeInteger(seconds)||seconds<=0)return `${message} Aguarde um pouco e tente novamente.`;
 const minutes=Math.floor(seconds/60),remainingSeconds=seconds%60;
 const duration=[];
 if(minutes)duration.push(`${minutes} ${minutes===1?'minuto':'minutos'}`);
 if(remainingSeconds)duration.push(`${remainingSeconds} ${remainingSeconds===1?'segundo':'segundos'}`);
 return `${message} Tente novamente em ${duration.join(' e ')}.`;
}
async function req(url,opt={}){
 const res=await (window.jettaProtectedFetch||fetch)(url,{credentials:'same-origin',cache:'no-store',...opt});
 if(url==='/api/auth/login'&&res.status===429)throw Error(loginRateLimitMessage(res.headers.get('Retry-After')));
 const body=await res.json();
 if(!res.ok)throw Error(body.erro||'Erro');
 return body;
}
async function refresh(){const revision=authRevision;try{const body=await req('/api/auth/me');if(revision===authRevision)show(true,body.usuario);}catch{if(revision===authRevision)show(false);}}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();const revision=++authRevision;$('loginMsg').textContent='Autenticando...';try{const body=await req('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','x-jetta-request':'web'},body:JSON.stringify({email:$('email').value,senha:$('senha').value})});if(revision!==authRevision)return;$('senha').value='';$('loginMsg').textContent='';show(true,body.usuario);}catch(err){if(revision!==authRevision)return;$('senha').value='';$('loginMsg').textContent=err.message;}});
$('logout').addEventListener('click',async()=>{authRevision++;try{await req('/api/auth/logout',{method:'POST',headers:{'x-jetta-request':'web'}});show(false);if($('deposits'))$('deposits').textContent='';}catch(e){alert(e.message);}});
$('loadDeposits')?.addEventListener('click',async()=>{try{const x=await req('/api/depositos/permitidos');$('deposits').replaceChildren(...(x.depositos.length?x.depositos.map(d=>{const p=document.createElement('p');p.textContent=`${d.Codigo} — ${d.Nome}`;return p;}):[document.createTextNode('Nenhum depósito cadastrado ou autorizado.') ]));}catch(e){$('deposits').textContent=e.message;}});
$('diagForm').addEventListener('submit',async e=>{e.preventDefault();const token=$('token').value;$('token').value='';try{const x=await req('/api/admin/diagnostico',{headers:{'x-diagnostic-token':token}});$('diagResult').textContent=`${x.banco} · ${x.objetos.filter(v=>v.resultado==='PASS').length}/${x.objetos.length} PASS`;}catch(err){$('diagResult').textContent=err.message;}});
window.addEventListener('jetta:pc01-session-revoked',()=>{authRevision++;show(false);$('loginMsg').textContent='Sua conta foi alterada. Entre novamente.';});
refresh();
