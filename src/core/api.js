export function createApi(store) {
 let authEpoch=0,sequence=0,lastApplied=0;
 async function request(path, data) {
  const epoch=(path==='login' || path==='mfa/login' || path==='logout') ? ++authEpoch : authEpoch;
  const requestId=++sequence;
  try {
   const response = await fetch('/api/' + path, { method:data === undefined ? 'GET':'POST', credentials:'same-origin', headers:data === undefined ? {} : {'Content-Type':'application/json','X-CSRF-Token':store.get().csrf || ''}, body:data === undefined ? undefined : JSON.stringify(data) });
   const result = await response.json();
   if(epoch!==authEpoch) return {ok:false,msg:'Your account changed. Please try again.',errors:['Your account changed. Please try again.']};
   const authenticatedTransition=['login','mfa/login','logout'].includes(path)&&!!result.state;
   // Network replies can arrive out of order. Keep the newest confirmed state,
   // including protection against an old 401 clearing a newer valid session.
   if(!authenticatedTransition&&requestId<lastApplied&&(result.state||response.status===401))return {...result,state:undefined,stale:true};
   // Requests sent while login/logout was pending may still carry the old cookie.
   // Once authentication completes, invalidate those requests as well.
   if(authenticatedTransition)authEpoch++;
   if (response.status === 401 && !['login','mfa/login','reset-password'].includes(path)) { authEpoch++; store.set({entered:false,username:'',csrf:'',role:'RESIDENT',actorId:'',view:'entry',selectedNoticeId:null,selectedManagedEventId:null,selectedWorkEventId:null,eventData:null,feedbacks:[],auditLog:[],changeRequests:[],notices:[],subscriptions:[],account:null,identityApplication:null,identityRequests:[]}); }
   if (result.state) { lastApplied=requestId;const current=store.get(); store.replace({...current,...result.state,view:result.state.entered ? current.view : 'entry'}); }
   return result;
  } catch { return {ok:false,msg:'Connection failed. Please try again.',errors:['Connection failed. Please try again.']}; }
 }
 return { request };
}
