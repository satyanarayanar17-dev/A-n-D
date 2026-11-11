/* Validated product URLs and browser-local collection preferences. */
(()=>{
 'use strict';
 const products=window.ADCatalog||[],realms=['angels','demons'],sizes=['S','M','L','XL','XXL'],views=['front','back','detail','360'];
 const key='ad-design-study-preferences',defaults={angels:'angels-heaven',demons:'demons-fire'};
 const slug=p=>p.title.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const byId=id=>products.find(p=>p.id===id),byPiece=value=>products.find(p=>p.id===value||slug(p)===value);
 function readRoute(href){
  const url=new URL(href,location.origin),piece=url.searchParams.get('piece'),p=piece?byPiece(piece):null;
  return {id:p?.id||null,realm:p?.realm||null,invalidPiece:Boolean(piece&&!p),view:views.includes(url.searchParams.get('view'))?url.searchParams.get('view'):'front',size:sizes.includes(url.searchParams.get('size'))?url.searchParams.get('size'):null};
 }
 function loadPreferences(){
  const result={realm:'angels',heroes:{...defaults}};
  try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(!saved||typeof saved!=='object')return result;if(realms.includes(saved.realm))result.realm=saved.realm;for(const realm of realms){const p=byId(saved.heroes?.[realm]);if(p?.realm===realm)result.heroes[realm]=p.id}}catch{}
  return result;
 }
 function savePreferences(realm,heroes){
  if(!realms.includes(realm))return;const clean={realm,heroes:{...defaults}};
  for(const r of realms){const p=byId(heroes[r]);if(p?.realm===r)clean.heroes[r]=p.id}
  try{localStorage.setItem(key,JSON.stringify(clean))}catch{}
 }
 function productURL(id,{view='front',size=null,href=location.href}={}){
  const p=byId(id);if(!p)return null;const base=new URL(href,location.origin),url=new URL(base.pathname,base.origin);
  url.searchParams.set('piece',slug(p));if(views.includes(view)&&view!=='front')url.searchParams.set('view',view);if(sizes.includes(size))url.searchParams.set('size',size);return url;
 }
 function collectionURL(href=location.href){const url=new URL(href,location.origin);for(const p of ['piece','view','size'])url.searchParams.delete(p);return url}
 const initial=loadPreferences(),route=readRoute(location.href),realm=route.realm||initial.realm;
 document.documentElement.dataset.realm=realm;
 const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=realm==='angels'?'#f3eee4':'#130e11';
 const favicon=document.querySelector('link[rel="icon"]');if(favicon)favicon.href='brand/favicon-'+realm+'.svg';
 window.ADDesignState={slug,readRoute,loadPreferences,savePreferences,productURL,collectionURL,initial,route};
})();
