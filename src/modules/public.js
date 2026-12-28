import { bindClick } from '../ui/dom.js';
import { html, heading, status, empty } from '../ui/view.js';

const when=value=>new Intl.DateTimeFormat('en-MY',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(value));

export function createPublic(ctx) {
 const host=ctx.slots.public;
 return {
  mount(){bindClick(host,'[data-public-go]',(event,el)=>{
   event.preventDefault();
   if(el.dataset.noticeId)ctx.actions.selectNotice(el.dataset.noticeId);
   ctx.actions.navigate(el.dataset.publicGo);
   if(el.dataset.noticeId){const detail=ctx.slots.notices.querySelector('.detail');detail?.focus();detail?.scrollIntoView({block:'start'});}
  });},
  render(){
   const s=ctx.store.get();
   // Filter independently of the signed-in role: this overview is always public.
   const notices=(s.notices||[]).filter(n=>['Published','Completed'].includes(n.status));
   const events=s.eventData?.publicEvents||[];
   const upcoming=events.filter(e=>e.status==='Published'&&Date.parse(e.end_at)>Date.now()).sort((a,b)=>Date.parse(a.start_at)-Date.parse(b.start_at));
   const eventPreview=upcoming.length?upcoming:events;
   host.innerHTML=html`${heading('Public updates','Explore project events and construction notices. Sign in when you want to register, follow updates or send feedback.')}
    <div class="public-overview">
     <section class="public-column" aria-labelledby="public-events-title"><div class="public-section-heading"><h2 id="public-events-title">Project events</h2><a href="#events" data-public-go="events">View all events</a></div><p class="public-description">Consultations, safety training and project briefings.</p>
      ${eventPreview.length?eventPreview.slice(0,3).map(e=>html`<article class="public-record"><h3><a href="#events" data-public-go="events">${e.title}</a></h3>${status(e.displayStatus||e.status)}<p>${when(e.start_at)} · ${e.venue}</p></article>`):empty('No public events yet. Check back for upcoming activities.')}
     </section>
     <section class="public-column" aria-labelledby="public-notices-title"><div class="public-section-heading"><h2 id="public-notices-title">Construction notices</h2><a href="#notices" data-public-go="notices">View all notices</a></div><p class="public-description">Approved works, schedules and local access changes.</p>
      ${notices.length?notices.slice(0,3).map(n=>html`<article class="public-record"><h3><a href="#notices" data-public-go="notices" data-notice-id="${n.id}">${n.title}</a></h3>${status(n.status)}<p>${n.area} · ${n.startDate} to ${n.endDate}</p></article>`):empty('No public construction notices at the moment.')}
     </section>
    </div><div class="public-bottom"><p>Planning your route?</p><a class="button ghost" href="#traffic" data-public-go="traffic">Open traffic & map</a></div>`;
  }
 };
}
