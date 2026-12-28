import assert from 'node:assert/strict';
import { createApi } from '../src/core/api.js';
import { preserveFormValues } from '../src/ui/dom.js';
const originalFetch=globalThis.fetch;
let passed=0;
const test=async(name,run)=>{await run();passed++;console.log('PASS '+name);};
const storeOf=initial=>{let state=initial;return {get:()=>state,set:patch=>state={...state,...patch},replace:next=>state=next};};
const reply=(status,body)=>({status,json:async()=>body});
try {
 await test('late action cannot restore private state after logout',async()=>{
  const store=storeOf({entered:true,username:'user',csrf:'csrf',view:'feedback'}),api=createApi(store);
  let completeAction;
  globalThis.fetch=async url=>url.endsWith('/action')?new Promise(resolve=>completeAction=resolve):reply(200,{ok:true,state:{entered:false,username:'',csrf:'',feedbacks:[]}});
  const action=api.request('action',{method:'submitFeedback',args:[]});
  await api.request('logout',{});
  completeAction(reply(200,{ok:true,state:{entered:true,username:'user',feedbacks:[{id:'private'}]}}));
  const result=await action;
  assert.equal(result.ok,false);assert.equal(store.get().entered,false);assert.deepEqual(store.get().feedbacks,[]);
 });
 await test('expired session clears username and sensitive records',async()=>{
  const store=storeOf({entered:true,username:'user',feedbacks:[{id:'private'}],csrf:'secret'}),api=createApi(store);
  globalThis.fetch=async()=>reply(401,{ok:false,msg:'Session ended'});
  await api.request('refresh',{});
  assert.equal(store.get().username,'');assert.equal(store.get().csrf,'');assert.deepEqual(store.get().feedbacks,[]);assert.equal(store.get().view,'entry');
 });
 await test('network failure is a recoverable action result',async()=>{
  globalThis.fetch=async()=>{throw new Error('offline');};
  const result=await createApi(storeOf({csrf:'token'})).request('action',{});
  assert.equal(result.ok,false);assert.match(result.errors[0],/Connection failed/);
 });
 await test('out-of-order replies cannot replace newer activity state',async()=>{
  const store=storeOf({entered:true,username:'user',csrf:'csrf',view:'events'}),api=createApi(store);let completeFirst;
  globalThis.fetch=async url=>url.endsWith('/first')?new Promise(resolve=>completeFirst=resolve):reply(200,{ok:true,state:{entered:true,eventData:{registered:2}}});
  const first=api.request('first',{});await api.request('second',{});
  completeFirst(reply(200,{ok:true,state:{entered:true,eventData:{registered:1}}}));await first;
  assert.equal(store.get().eventData.registered,2);
 });
 await test('an old unauthorized reply cannot clear a newer confirmed session',async()=>{
  const store=storeOf({entered:true,username:'user',csrf:'csrf',view:'events'}),api=createApi(store);let completeFirst;
  globalThis.fetch=async url=>url.endsWith('/first')?new Promise(resolve=>completeFirst=resolve):reply(200,{ok:true,state:{entered:true,username:'user',eventData:{registered:2}}});
  const first=api.request('first',{});await api.request('second',{});
  completeFirst(reply(401,{ok:false,msg:'Old response'}));await first;
  assert.equal(store.get().entered,true);assert.equal(store.get().eventData.registered,2);
 });
 await test('successful account switch takes priority over a refresh started during login',async()=>{
  const store=storeOf({entered:true,username:'old-user',csrf:'old',view:'events'}),api=createApi(store);let completeLogin;
  globalThis.fetch=async url=>url.endsWith('/login')?new Promise(resolve=>completeLogin=resolve):reply(200,{ok:true,state:{entered:true,username:'old-user'}});
  const login=api.request('login',{});await api.request('refresh',{});
  completeLogin(reply(200,{ok:true,state:{entered:true,username:'new-user'}}));await login;
  assert.equal(store.get().username,'new-user');
 });
 await test('refresh issued during account switching cannot restore the previous account',async()=>{
  const store=storeOf({entered:true,username:'old-user',csrf:'old',view:'events'}),api=createApi(store);let completeLogin,completeRefresh;
  globalThis.fetch=async url=>new Promise(resolve=>{if(url.endsWith('/login'))completeLogin=resolve;else completeRefresh=resolve;});
  const login=api.request('login',{}),refresh=api.request('refresh',{});
  completeLogin(reply(200,{ok:true,state:{entered:true,username:'new-user'}}));await login;
  completeRefresh(reply(200,{ok:true,state:{entered:true,username:'old-user'}}));await refresh;
  assert.equal(store.get().username,'new-user');
 });
 await test('unfinished text survives form replacement without restoring passwords or file inputs',async()=>{
  const field={id:'title',value:'Draft work',type:'text',hasAttribute:()=>false};
  const replacement={tagName:'INPUT',value:''};
  let selector='';
  const restore=preserveFormValues({querySelectorAll:s=>{selector=s;return [field];},querySelector:()=>replacement});
  restore();assert.equal(replacement.value,'Draft work');assert.match(selector,/not\(\[type="file"\]\)/);assert.match(selector,/not\(\[type="password"\]\)/);
 });
 await test('removed select option cannot restore an unavailable record',async()=>{
  const field={id:'notice',value:'old',type:'select-one',hasAttribute:()=>false};
  const replacement={tagName:'SELECT',value:'new',options:[{value:'new'}]};
  const restore=preserveFormValues({querySelectorAll:()=>[field],querySelector:()=>replacement});
  restore();assert.equal(replacement.value,'new');
 });
 console.log(`\nClient regression checks: ${passed} passed.`);
} finally {globalThis.fetch=originalFetch;}
