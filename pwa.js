// Telepítés a kezdőképernyőre / asztalra
(()=>{
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
// a telefon felső sávja mindig az app háttérszínét kapja (világos/sötét módban is)
const meta=document.querySelector('meta[name=theme-color]');
const paint=()=>{const c=getComputedStyle(document.body).getPropertyValue('--bg').trim();if(c)meta.content=c};
const mo=new MutationObserver(paint);
for(const el of[document.documentElement,document.body])mo.observe(el,{attributes:true,attributeFilter:['data-theme','class']});
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',paint);
paint();
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
if(standalone)return;
const KEY='biolecke:telepites-elrejtve';
try{if(localStorage.getItem(KEY))return}catch{}
const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let ask=null,bar=null;
const css=document.createElement('style');
css.textContent='#telepit{position:fixed;right:10px;bottom:calc(78px + env(safe-area-inset-bottom));z-index:51;display:flex;gap:4px;align-items:center;background:var(--card);border:2px solid var(--acc);border-radius:999px;padding:4px 6px 4px 12px;font-weight:900;box-shadow:0 3px 10px rgba(0,0,0,.2)}#telepit button{background:none;border:0;font:inherit;font-weight:900;color:inherit;padding:4px 6px}body:has(#lesson[style*="block"]) #telepit,body:has(#pop) #telepit{display:none}#telepit.sugo{left:10px;border-radius:16px;align-items:flex-start;font-weight:700}#telepit.sugo span{flex:1}';
document.head.append(css);
const hide=()=>{bar?.remove();bar=null};
function show(){
  if(bar)return;
  bar=document.createElement('div');bar.id='telepit';
  bar.innerHTML='<button type="button">📲 App telepítése</button><button type="button" aria-label="Bezárás">✕</button>';
  const[go,close]=bar.querySelectorAll('button');
  close.onclick=()=>{hide();try{localStorage.setItem(KEY,'1')}catch{}};
  go.onclick=async()=>{
    if(ask){ask.prompt();await ask.userChoice;ask=null;hide();return}
    bar.className='sugo';
    const s=document.createElement('span');
    s.textContent='iPhone/iPad: koppints a Megosztás ikonra (négyzet felfelé nyíllal), majd „Főképernyőhöz adás”, végül „Hozzáadás”.';
    go.replaceWith(s);
  };
  document.body.append(bar);
}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();ask=e;show()});
addEventListener('appinstalled',hide);
if(ios)show();
})();
