const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context={window:{},URL,location:{origin:'https://example.test',href:'https://example.test/preview/'},document:{documentElement:{dataset:{}},querySelector:()=>null},localStorage:{getItem:()=>null,setItem:()=>{} }};
vm.createContext(context);vm.runInContext(fs.readFileSync('dist/catalog.js','utf8'),context);
const code=fs.readFileSync('dist/preview/state.js','utf8');vm.runInContext(code,context);const state=context.window.ADDesignState,products=context.window.ADCatalog;
for(const p of products){
 const url=state.productURL(p.id,{view:'back',size:'M'}),route=state.readRoute(url.href);
 assert.equal(route.id,p.id);assert.equal(route.realm,p.realm);assert.equal(route.view,'back');assert.equal(route.size,'M');assert.equal(route.invalidPiece,false);
 assert.equal(state.readRoute('https://example.test/preview/?piece='+p.id).id,p.id);
 assert.equal(state.readRoute(state.collectionURL(url.href).href).id,null);
}
const invalid=state.readRoute('https://example.test/preview/?piece=inner-fire&view=unknown&size=invalid');assert.equal(invalid.id,'demons-fire');assert.equal(invalid.view,'front');assert.equal(invalid.size,null);
assert.equal(state.readRoute('https://example.test/preview/?piece=missing').invalidPiece,true);
assert.equal(state.productURL('missing'),null);
context.localStorage.getItem=()=>JSON.stringify({realm:'demons',heroes:{angels:'demons-fire',demons:'demons-wicked'}});const preferences=state.loadPreferences();assert.equal(preferences.realm,'demons');assert.equal(preferences.heroes.angels,'angels-heaven');assert.equal(preferences.heroes.demons,'demons-wicked');
context.localStorage.getItem=()=>'{invalid';assert.equal(state.loadPreferences().realm,'angels');
context.localStorage.getItem=()=>{throw Error('Storage blocked')};assert.equal(state.loadPreferences().heroes.demons,'demons-fire');
context.localStorage.setItem=()=>{throw Error('Storage blocked')};assert.doesNotThrow(()=>state.savePreferences('angels',{angels:'angels-heaven',demons:'demons-fire'}));
console.log('13 product links round-trip; aliases, view/size validation, collection URLs and unavailable storage pass.');
