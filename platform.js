// Bejelentkezés és tárolás Supabase-szel. Az app ugyanazokat a hívásokat használja, mint korábban.
(()=>{
if(/type=recovery/.test(location.hash))try{sessionStorage.setItem('biolecke:recovery','1')}catch{}
let recovering=/type=recovery/.test(location.hash);
try{recovering=recovering||sessionStorage.getItem('biolecke:recovery')==='1'}catch{}
const sb=supabase.createClient(BL_CONFIG.url,BL_CONFIG.key);
const BL=window.BL={sb,admin:false,email:'',uid:null};
const SHARED=/^(kem-)?(own|histo|s-[\w.]+)$/;       // ezt mindenki látja, csak az admin írhatja
BL.shared=id=>SHARED.test(id);
const must=r=>{if(r.error)throw{code:r.error.code==='42501'?'invalid_argument':'unavailable',message:r.error.message};return r.data};
const snapOf=(data,exists)=>({exists,data:()=>data,metadata:{fromCache:false}});

const collection={
  doc:id=>{
    const table=()=>SHARED.test(id)?'content':'user_docs';
    const sel=()=>{let q=sb.from(table()).select('data').eq('doc_id',id);if(!SHARED.test(id))q=q.eq('user_id',BL.uid);return q};
    return{
      get:async()=>{const d=must(await sel().maybeSingle());return snapOf(d?.data,!!d)},
      set:async data=>{
        if(SHARED.test(id)){if(!BL.admin)return;must(await sb.from('content').upsert({doc_id:id,data}))}
        else must(await sb.from('user_docs').upsert({user_id:BL.uid,doc_id:id,data}));
      }
    };
  },
  onSnapshot(cb,err){
    let off=false,last=0;
    const load=async()=>{
      last=Date.now();
      try{
        const[mine,all]=await Promise.all([
          sb.from('user_docs').select('doc_id,data').eq('user_id',BL.uid).then(must),
          sb.from('content').select('doc_id,data').then(must)]);
        if(off)return;
        const docs=[...mine.filter(r=>!SHARED.test(r.doc_id)),...all].map(r=>({id:r.doc_id,data:()=>r.data,metadata:{}}));
        cb({docs,metadata:{fromCache:false}});
      }catch(e){if(!off){off=true;err?.(e)}}
    };
    const seen=()=>{if(document.visibilityState==='visible'&&Date.now()-last>30000)load()};
    document.addEventListener('visibilitychange',seen);load();
    return()=>{off=true;document.removeEventListener('visibilitychange',seen)};
  }
};

// Fájlok: csak az admin tölthet fel és törölhet, a tanulók olvashatják.
BL.assetUrl=async id=>{const r=await sb.storage.from('materials').createSignedUrl(id,3600);if(r.error)throw{message:r.error.message};return r.data.signedUrl};
const assets={
  upload:async blob=>{
    const id='up_'+crypto.randomUUID().replaceAll('-','');
    const r=await sb.storage.from('materials').upload(id,blob,{contentType:blob.type||'application/octet-stream'});
    if(r.error)throw{message:r.error.message};
    return{id};
  },
  delete:async id=>{const r=await sb.storage.from('materials').remove([id]);if(r.error)throw{message:r.error.message}}
};
const downloads={save:async({filename,data})=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=filename;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}};

/* ---------- belépés ---------- */
// a megerősítő linkből érkező hibaüzenet (pl. lejárt link)
const linkError=/error_description=/.test(location.hash)?'Az e-mailben kapott link lejárt vagy már fel lett használva. Kérj új levelet.':'';
const hu=m=>/Invalid login/i.test(m)?'Hibás e-mail-cím vagy jelszó.':/already registered/i.test(m)?'Ezzel az e-mail-címmel már van profil. Jelentkezz be.':
  /at least|weak/i.test(m)?'A jelszó túl rövid vagy túl egyszerű (legalább 8 karakter).':/not confirmed/i.test(m)?'Az e-mail-cím még nincs megerősítve.':
  /rate limit|too many/i.test(m)?'Túl sok próbálkozás. Várj egy kicsit.':/valid email|invalid.*email|email.*invalid/i.test(m)?'Ez nem érvényes e-mail-cím.':
  /fetch|network/i.test(m)?'Nem érem el a szervert. Ellenőrizd az internetet.':'Nem sikerült: '+m;
function loginScreen(){
  return new Promise(done=>{
    const box=document.createElement('div');box.id='login';
    box.innerHTML=`<form novalidate><h1>🌿 BioLecke</h1><p>Biológia és kémia érettségi felkészülés</p>
      <label>E-mail-cím<input name="email" type="email" autocomplete="username" required></label>
      <label>Jelszó<input name="pw" type="password" autocomplete="current-password" minlength="8" required></label>
      <button class="btn" name="in" type="submit">Bejelentkezés</button>
      <button class="btn alt" name="up" type="button">Új profil létrehozása</button>
      <button class="back" name="again" type="button" hidden>Megerősítő levél újraküldése</button>
      <button class="back" name="forgot" type="button">Elfelejtett jelszó</button>
      <p role="alert" class="msg"></p>
      <p class="mute">Az e-mail-címedet és a tanulási haladásodat tároljuk, hogy bármelyik eszközön folytathasd.</p></form>`;
    document.body.append(box);
    const f=box.querySelector('form'),msg=f.querySelector('.msg');
    msg.textContent=linkError;
    const back=location.origin+location.pathname;
    f.again.onclick=async()=>{f.again.hidden=true;const r=await sb.auth.resend({type:'signup',email:f.email.value.trim(),options:{emailRedirectTo:back}});msg.textContent=r.error?hu(r.error.message):'Elküldtük újra. Nézd meg a levélszemét mappát is.'};
    f.forgot.onclick=async()=>{
      const email=f.email.value.trim();
      if(!email){msg.textContent='Írd be fent az e-mail-címedet, majd kattints újra az „Elfelejtett jelszó” gombra.';f.email.focus();return}
      f.forgot.disabled=true;msg.textContent='Egy pillanat…';
      const r=await sb.auth.resetPasswordForEmail(email,{redirectTo:back});
      msg.textContent=r.error?hu(r.error.message):'Ha van profil ezzel a címmel, elküldtük a levelet. Nézd meg a levélszemét mappát is.';
      f.forgot.disabled=false;
    };
    const run=async register=>{
      const email=f.email.value.trim(),password=f.pw.value;
      if(!email||!password){msg.textContent='Add meg az e-mail-címet és a jelszót.';return}
      if(register&&password.length<8){msg.textContent='A jelszó legalább 8 karakter legyen.';return}
      f.in.disabled=f.up.disabled=true;msg.textContent='Egy pillanat…';
      try{
        const r=register?await sb.auth.signUp({email,password,options:{emailRedirectTo:back}}):await sb.auth.signInWithPassword({email,password});
        if(r.error)throw r.error;
        if(!r.data.session){msg.textContent='Elküldtük a megerősítő levelet. Kattints a benne lévő linkre (nézd meg a levélszemét mappát is). Ha már van profilod ezzel a címmel, egyszerűen jelentkezz be.';f.again.hidden=false}
        else{box.remove();done(r.data.session);return}
      }catch(e){msg.textContent=hu(e.message||'');f.again.hidden=!/not confirmed/i.test(e.message||'')}
      f.in.disabled=f.up.disabled=false;
    };
    f.onsubmit=e=>{e.preventDefault();run(false)};
    f.up.onclick=()=>run(true);
  });
}
// új jelszó a levélben kapott link után
function newPasswordScreen(){
  return new Promise(done=>{
    const box=document.createElement('div');box.id='login';
    box.innerHTML=`<form novalidate><h1>🔑 Új jelszó</h1>
      <label>Új jelszó<input name="pw" type="password" autocomplete="new-password" minlength="8" required></label>
      <label>Még egyszer<input name="pw2" type="password" autocomplete="new-password" minlength="8" required></label>
      <button class="btn" name="save" type="submit">Mentés</button><p role="alert" class="msg"></p></form>`;
    document.body.append(box);
    const f=box.querySelector('form'),msg=f.querySelector('.msg');
    f.onsubmit=async e=>{
      e.preventDefault();
      if(f.pw.value.length<8){msg.textContent='A jelszó legalább 8 karakter legyen.';return}
      if(f.pw.value!==f.pw2.value){msg.textContent='A két jelszó nem egyezik.';return}
      f.save.disabled=true;msg.textContent='Egy pillanat…';
      const r=await sb.auth.updateUser({password:f.pw.value});
      if(r.error){msg.textContent=/different from the old/i.test(r.error.message)?'Az új jelszó nem lehet ugyanaz, mint a régi.':hu(r.error.message);f.save.disabled=false;return}
      try{sessionStorage.removeItem('biolecke:recovery')}catch{}
      box.remove();done();
    };
  });
}
// halvány vízjel a tanuló e-mail-címével: a képernyőfotón is látszik
function watermark(text){
  const esc=text.replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
  const w=Math.max(260,text.length*9+60);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="190"><text x="${w/2}" y="100" text-anchor="middle" transform="rotate(-24 ${w/2} 95)" font-family="sans-serif" font-size="15" fill="#808080" fill-opacity=".16">${esc}</text></svg>`;
  const d=document.createElement('div');d.id='vizjel';d.setAttribute('aria-hidden','true');
  d.style.cssText='position:fixed;inset:0;z-index:20;pointer-events:none;-webkit-print-color-adjust:exact;print-color-adjust:exact';
  d.style.backgroundImage=`url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  document.body.append(d);
}
// jogosultság: a szerver mondja meg; net nélkül az utoljára ismert állapot marad
async function flag(fn,name){
  const key='biolecke:'+name+':'+BL.uid;
  try{const r=await sb.rpc(fn);if(r.error)throw r.error;const v=r.data===true;try{localStorage.setItem(key,v?'1':'')}catch{}return v}
  catch{try{return localStorage.getItem(key)==='1'}catch{return false}}
}
function waitScreen(){
  return new Promise(done=>{
    const box=document.createElement('div');box.id='login';
    box.innerHTML=`<form><h1>⏳ Jóváhagyásra vár</h1><p>Az e-mail-címed rendben. Az admin még nem hagyta jóvá a profilodat. Ezt csak egyszer kell megvárni.</p><p class="mute who"></p>
      <button class="btn" name="re" type="submit">Ellenőrzöm újra</button><button class="btn alt" name="out" type="button">Kijelentkezés</button><p role="alert" class="msg"></p></form>`;
    document.body.append(box);
    const f=box.querySelector('form');f.querySelector('.who').textContent=BL.email;
    f.onsubmit=async e=>{e.preventDefault();f.re.disabled=true;if(await flag('is_approved','ok')){box.remove();done()}else{f.querySelector('.msg').textContent='Még nincs jóváhagyva.';f.re.disabled=false}};
    f.out.onclick=async()=>{await sb.auth.signOut();location.reload()};
  });
}
const ready=(async()=>{
  await new Promise(r=>document.readyState==='loading'?addEventListener('DOMContentLoaded',r):r());
  let session=(await sb.auth.getSession()).data.session;
  if(!session)session=await loginScreen();
  BL.uid=session.user.id;BL.email=session.user.email;
  if(linkError||/access_token=/.test(location.hash))history.replaceState(null,'',location.pathname);
  if(recovering)await newPasswordScreen();
  BL.admin=await flag('is_admin','admin');
  if(!BL.admin&&!await flag('is_approved','ok')){await waitScreen();BL.admin=await flag('is_admin','admin')}
  document.body.classList.toggle('admin',BL.admin);
  if(!BL.admin)watermark(BL.email);
  if(BL.admin)sb.rpc('list_users').then(r=>{const n=(r.data||[]).filter(u=>!u.approved&&u.confirmed).length;const b=document.getElementById('abtn');if(n&&b)b.textContent='🛠️'+n});
})();
/* ---------- tananyag a zárt tárhelyről ---------- */
const BUCKET='tananyag',LIFE=6*3600;
let FILES=[],LINKS={},SCRIPTS=[];
// kép vagy adatfájl ideiglenes, lejáró linkje
BL.url=path=>LINKS[path]||'';
async function sign(){
  const r=await sb.storage.from(BUCKET).createSignedUrls(FILES,LIFE);
  if(r.error)throw r.error;
  LINKS=Object.fromEntries(r.data.filter(x=>x.signedUrl).map(x=>[x.path,x.signedUrl]));
}
async function file(path){
  for(let i=1;;i++){
    const r=await sb.storage.from(BUCKET).download(path);
    if(!r.error)return r.data;
    if(i===3)throw r.error;
    await new Promise(f=>setTimeout(f,700*i));
  }
}
BL.json=async path=>JSON.parse(await (await file(path)).text());
function notice(title,text){
  document.getElementById('login')?.remove();
  const box=document.createElement('div');box.id='login';
  box.innerHTML=`<form><h1></h1><p></p><button class="btn" type="submit">Újrapróbálom</button><button class="btn alt" name="out" type="button">Kijelentkezés</button></form>`;
  box.querySelector('h1').textContent=title;box.querySelector('p').textContent=text;
  box.querySelector('[name=out]').onclick=async()=>{await sb.auth.signOut();location.reload()};
  box.querySelector('form').onsubmit=e=>{e.preventDefault();location.reload()};
  document.body.append(box);
}
// feltöltés: csak az admin, a kicsomagolt „tananyag” mappát kell kiválasztani
const TYPES={js:'text/javascript',json:'application/json',webp:'image/webp',png:'image/png',jpg:'image/jpeg'};
BL.uploader=()=>{
  document.getElementById('login')?.remove();document.querySelector('#pop')?.remove();
  const box=document.createElement('div');box.id='login';
  box.innerHTML=`<form><h1>📦 Tananyag feltöltése</h1><p>Csomagold ki a tananyag zipet, majd válaszd ki a <b>tananyag</b> mappát.</p>
    <input type="file" webkitdirectory multiple aria-label="A tananyag mappa"><p role="alert" class="msg"></p>
    <button class="btn alt" name="close" type="button">Mégse</button></form>`;
  document.body.append(box);
  const input=box.querySelector('input'),msg=box.querySelector('.msg');
  box.querySelector('[name=close]').onclick=()=>location.reload();
  input.onchange=async()=>{
    const all=new Map([...input.files].map(f=>[f.webkitRelativePath.split('/').slice(1).join('/'),f]));
    const man=all.get('manifest.json');
    if(!man){msg.textContent='Ebben a mappában nincs manifest.json. A „tananyag” mappát válaszd ki.';return}
    const list=JSON.parse(await man.text()).files,missing=list.filter(p=>!all.has(p));
    if(missing.length){msg.textContent=`Hiányzik ${missing.length} fájl, például: ${missing[0]}. Csomagold ki újra a zipet.`;return}
    input.disabled=true;
    let done=0;const failed=[],queue=[...list];
    const put=async p=>{
      for(let i=1;i<=3;i++){
        const r=await sb.storage.from(BUCKET).upload(p,all.get(p),{upsert:true,contentType:TYPES[p.split('.').pop()]});
        if(!r.error)return true;
        await new Promise(f=>setTimeout(f,1000*i));
      }
      return false;
    };
    await Promise.all([1,2,3,4].map(async()=>{while(queue.length){const p=queue.shift();if(!await put(p))failed.push(p);msg.textContent=`Feltöltés: ${++done}/${list.length}`}}));
    // a jegyzék utoljára megy fel, így félig feltöltött anyag nem indul el
    if(!failed.length&&await put('manifest.json')){msg.textContent='✅ Kész. Betöltöm az appot…';setTimeout(()=>location.reload(),1500)}
    else{msg.textContent=`${failed.length||1} fájl nem ment fel. Válaszd ki újra a mappát. (Lefutott az 1. SQL?)`;input.disabled=false;input.value=''}
  };
};
async function loadContent(){
  const view=document.getElementById('view');
  try{
    let man;
    try{man=await BL.json('manifest.json')}
    catch{
      if(BL.admin)return BL.uploader();
      return notice('A tananyag most nem érhető el','Lehet, hogy éppen frissül, vagy nincs internet. Próbáld újra később.');
    }
    FILES=man.files;SCRIPTS=man.scripts;
    await sign();
    const code=await Promise.all(SCRIPTS.map(file));
    for(let i=0;i<code.length;i++)await new Promise((ok,no)=>{
      const s=document.createElement('script');s.src=URL.createObjectURL(new Blob([code[i]],{type:'text/javascript'}));
      s.onload=()=>{URL.revokeObjectURL(s.src);ok()};s.onerror=no;document.body.append(s);
    });
    setInterval(()=>sign().catch(()=>{}),(LIFE/2)*1000);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sign().catch(()=>{})});
  }catch{view.textContent='';notice('Nem sikerült betölteni','Ellenőrizd az internetet, és próbáld újra.')}
}
ready.then(loadContent);

sb.auth.onAuthStateChange(e=>{if(e==='SIGNED_OUT'&&BL.uid&&!BL.leaving)location.reload()});

const caps={db:{collection:()=>collection},user:{id:async()=>BL.uid},assets,downloads};
window.claude={use:async n=>{if(n==='downloads')return downloads;if(!(n in caps))return null;await ready;return caps[n]},hot:{ready:start=>ready.then(()=>start())}};
})();
