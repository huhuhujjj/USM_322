import { APP_CONFIG } from '../config/app.js';
import { bindClick, bindSearch } from '../ui/dom.js';
import { html, heading, status, empty, field, input, options } from '../ui/view.js';
import { filterNotices } from '../domain/notices.js';
import { visibleNotices } from '../domain/access.js';

const SDK_SRC = 'https://maps.googleapis.com/maps/api/js';
let sdkPromise = null;

function loadSdk(key) {
  // Share the SDK load across retries and map instances; allow retry on failure.
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise(resolve => {
    if (window.google && window.google.maps) return resolve(window.google.maps);
    const script = document.createElement('script');
    script.src = SDK_SRC + '?key=' + encodeURIComponent(key) + '&v=weekly';
    script.async = true;
    script.onload = () => resolve(window.google && window.google.maps ? window.google.maps : null);
    script.onerror = () => { sdkPromise = null; resolve(null); };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

function createMapAdapter() {
  let maps = null;
  let map = null;
  let markers = [];
  return {
    available: false,
    async init(canvas, { key, center, zoom, onSelect }) {
      maps = await loadSdk(key);
      if (!maps || !canvas) return false;
      map = new maps.Map(canvas, { center, zoom, mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
      this._onSelect = onSelect;
      this.available = true;
      return true;
    },
    render(notices) {
      if (!this.available || !map) return;
      // Remove old markers before drawing the filtered records to avoid duplicates.
      markers.forEach(m => m.setMap(null));
      markers = notices.filter(n => Number.isFinite(n.lat) && Number.isFinite(n.lng)).map(n => {
        const marker = new maps.Marker({ position: { lat: n.lat, lng: n.lng }, map, title: n.title + ' (' + n.area + ')' });
        marker.addListener('click', () => this._onSelect && this._onSelect(n.id));
        return marker;
      });
    },
    focus(notice) {
      if (!this.available || !map || !notice || !Number.isFinite(notice.lat) || !Number.isFinite(notice.lng)) return;
      map.panTo({ lat: notice.lat, lng: notice.lng });
    },
    destroy() {
      markers.forEach(m => m.setMap(null));
      markers = [];
      map = null;
      this.available = false;
    }
  };
}

export function createTraffic(ctx) {
  const host = ctx.slots.traffic;
  let provider = null;
  let attempted = false;
  let mapError = '';
  let statusFilter = 'ALL';
  let searchQuery = '';

  const filteredNotices = state => filterNotices(visibleNotices(state.role, state.notices, state.actorId), [], { status: statusFilter, query: searchQuery });

  async function startMap() {
    if (!APP_CONFIG.googleMapsKey) {
      mapError = 'Please configure a Google Maps API Key in src/config/app.js before loading the interactive map.';
      ctx.store.set({});
      return;
    }
    attempted = true;
    mapError = '';
    if (provider) provider.destroy();
    provider = createMapAdapter();
    const ok = await provider.init(host.querySelector('#mapCanvas'), {
      key: APP_CONFIG.googleMapsKey,
      center: APP_CONFIG.mapCenter,
      zoom: APP_CONFIG.mapZoom,
      onSelect: id => ctx.actions.selectNotice(id)
    });
    if (ok) {
      provider.render(filteredNotices(ctx.store.get()));
    } else {
      mapError = 'The map SDK could not be loaded. Corridor impact filters and advisories remain available below.';
      provider = null;
      ctx.store.set({});
    }
  }

  const renderSelectedHtml = n => n ? html`<strong>Selected Work Zone: ${n.id} · ${n.title}</strong><br><span>Corridor: ${n.area} · Dates: ${n.startDate} to ${n.endDate}</span><br><span><strong>Impact:</strong> ${n.impact}</span><br><span><strong>Recommended Action:</strong> ${n.advice}</span>` : 'Click any corridor impact row or map marker to inspect detailed traffic advisories and alternative routes.';
  const renderImpactListHtml = (notices, selectedId) => notices.length ? html`${notices.map(n => html`<button class="${n.id === selectedId ? 'is-selected' : ''}" data-notice="${n.id}"><div><strong>${n.area} · ${n.title}</strong><div class="muted">${n.startDate} → ${n.endDate}</div><span>${n.impact}</span></div>${status(n.status)}</button>`)}` : empty('No work zones match the selected corridor or status filter.');

  return {
    mount() {
      bindClick(host, '[data-map]', startMap);
      bindClick(host, '[data-notice]', (event, el) => {
        const id = el.dataset.notice;
        ctx.actions.selectNotice(id);
        const target = ctx.store.get().notices.find(n => n.id === id);
        if (provider && provider.available && target) provider.focus(target);
      });
      bindSearch(host, '#mapSearch', value => {
        searchQuery = value;
        ctx.store.set({});
      });
      host.addEventListener('change', event => {
        if (event.target.id === 'mapStatusFilter') {
          statusFilter = event.target.value;
          ctx.store.set({});
        }
      });
    },
    render() {
      const s = ctx.store.get();
      const baseNotices = visibleNotices(s.role, s.notices, s.actorId);
      const statuses = [...new Set(baseNotices.map(n => n.status))];
      if (statusFilter !== 'ALL' && !statuses.includes(statusFilter)) statusFilter = 'ALL';

      const notices = filteredNotices(s);
      const selected = notices.find(n => n.id === s.selectedNoticeId) || baseNotices.find(n => n.id === s.selectedNoticeId);

      if (provider && provider.available && host.querySelector('#mapCanvas')) {
        // Keep the live map canvas when filters or selection trigger a render.
        provider.render(notices);
        const listHost = host.querySelector('#impactListHost');
        if (listHost) listHost.innerHTML = renderImpactListHtml(notices, s.selectedNoticeId);
        const selectedHost = host.querySelector('#selectedNotice');
        if (selectedHost) selectedHost.innerHTML = renderSelectedHtml(selected);
        return;
      }

      const mapNote = mapError || (APP_CONFIG.googleMapsKey ? `Interactive map ready. Click "Load Google Map" below to render ${notices.length} corridor marker(s).` : 'Google Maps is optional for this prototype. Add a key in src/config/app.js to enable the interactive map.');
      host.innerHTML = html`${heading('Traffic & Map', 'Find work zones by corridor or status. Select a row or map marker to view travel advice.')}
        <div class="card filter-bar"><div class="filter-grid two-col">${field('Keyword Search', input('mapSearch', 'search', searchQuery, 'Search title, ID, corridor, or impact...'))}
        <label>Filter by Work Status<select id="mapStatusFilter">${options([['ALL', 'All Visible Statuses'], ...statuses], statusFilter)}</select></label></div></div>
        <div class="traffic-layout">
          <section class="card traffic-zones"><h2>Corridor Impact Zones <span>(${notices.length})</span></h2><div id="impactListHost" class="impact-list">${renderImpactListHtml(notices, s.selectedNoticeId)}</div><div id="selectedNotice" class="selected-note">${renderSelectedHtml(selected)}</div></section>
          <div class="map-panel"><div id="mapCanvas" class="map-canvas"><div class="map-placeholder">${mapNote}</div></div>
          <div class="map-actions"><button class="primary" data-map="load">${attempted ? 'Retry Map Loading' : 'Load Google Map'}</button><p>If the map SDK is offline or restricted, corridor advisories and route filters remain available.</p></div></div>
        </div>`;
    },
    destroy() {
      if (provider) provider.destroy();
    }
  };
}
