(function(){
  "use strict";

  /* ============ State ============ */
  const state = {
    unit: 'c', // c | f
    lat: null, lon: null,
    placeName: '', placeAdmin: '',
    data: null,
    tz: 'auto'
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    search: $('searchInput'), suggest: $('suggest'),
    locateBtn: $('locateBtn'), unitC: $('unitC'), unitF: $('unitF'),
    placeName: $('placeName'), placeCoord: $('placeCoord'),
    tempBig: $('tempBig'), condition: $('condition'), feelsLike: $('feelsLike'),
    hiToday: $('hiToday'), loToday: $('loToday'),
    statusLine: $('statusLine'),
    hourlyStrip: $('hourlyStrip'), dayList: $('dayList'), detailsGrid: $('detailsGrid'),
    rangeNote: $('rangeNote'), updatedNote: $('updatedNote'),
    canvas: $('skyCanvas')
  };

  function setStatus(msg, isError){
    els.statusLine.textContent = msg || '';
    els.statusLine.classList.toggle('error', !!isError);
  }

  /* ============ WMO weather code -> description/icon family ============ */
  const WMO = {
    0:  ['Clear sky','sun'],
    1:  ['Mostly clear','sun'],
    2:  ['Partly cloudy','cloud-sun'],
    3:  ['Overcast','cloud'],
    45: ['Fog','fog'], 48: ['Freezing fog','fog'],
    51: ['Light drizzle','rain'], 53: ['Drizzle','rain'], 55: ['Dense drizzle','rain'],
    56: ['Freezing drizzle','rain'], 57: ['Dense freezing drizzle','rain'],
    61: ['Light rain','rain'], 63: ['Rain','rain'], 65: ['Heavy rain','rain'],
    66: ['Freezing rain','rain'], 67: ['Heavy freezing rain','rain'],
    71: ['Light snow','snow'], 73: ['Snow','snow'], 75: ['Heavy snow','snow'],
    77: ['Snow grains','snow'],
    80: ['Light showers','rain'], 81: ['Showers','rain'], 82: ['Violent showers','rain'],
    85: ['Snow showers','snow'], 86: ['Heavy snow showers','snow'],
    95: ['Thunderstorm','storm'], 96: ['Thunderstorm + hail','storm'], 99: ['Severe thunderstorm','storm']
  };
  function wmoInfo(code){ return WMO[code] || ['Unknown','cloud']; }

  /* ============ SVG icon set (inline, theme-colored) ============ */
  function icon(family, size){
    size = size || 24;
    const stroke = 'currentColor';
    const sunFill = 'var(--sun)';
    switch(family){
      case 'sun': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><circle cx="12" cy="12" r="5" fill="${sunFill}"/><g stroke="${sunFill}" stroke-width="1.6" stroke-linecap="round"><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M19.8 4.2l-2.1 2.1M6.3 17.7l-2.1 2.1"/></g></svg>`;
      case 'cloud-sun': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><circle cx="8.5" cy="9" r="4" fill="${sunFill}"/><path d="M6 19h11a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.2 13.1 3.6 3.6 0 0 0 6 19z" fill="var(--cloud)"/></svg>`;
      case 'cloud': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><path d="M6 18h11.5a4.2 4.2 0 0 0 .7-8.34A6.3 6.3 0 0 0 6.1 12.2 3.8 3.8 0 0 0 6 18z" fill="var(--cloud)"/></svg>`;
      case 'rain': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><path d="M6 14h11.5a4.2 4.2 0 0 0 .7-8.34A6.3 6.3 0 0 0 6.1 8.2 3.8 3.8 0 0 0 6 14z" fill="var(--cloud)"/><g stroke="var(--rain)" stroke-width="1.7" stroke-linecap="round"><path d="M8 18v2.4M12.5 18v2.4M17 18v2.4"/></g></svg>`;
      case 'snow': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><path d="M6 13h11.5a4.2 4.2 0 0 0 .7-8.34A6.3 6.3 0 0 0 6.1 7.2 3.8 3.8 0 0 0 6 13z" fill="var(--cloud)"/><g stroke="#cfe6ff" stroke-width="1.6" stroke-linecap="round"><path d="M8.5 17.5v4M6.7 19h3.6M12.5 17.5v4M10.7 19h3.6M16.5 17.5v4M14.7 19h3.6"/></g></svg>`;
      case 'fog': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><g stroke="var(--cloud)" stroke-width="2" stroke-linecap="round"><path d="M4 9h16M4 13h16M4 17h12"/></g></svg>`;
      case 'storm': return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><path d="M6 12h11.5a4.2 4.2 0 0 0 .7-8.34A6.3 6.3 0 0 0 6.1 6.2 3.8 3.8 0 0 0 6 12z" fill="var(--cloud)"/><path d="M12.5 12.5l-2.4 4.2h2.6l-2 4.3 5-5.6h-2.7l2-2.9z" fill="${sunFill}"/></svg>`;
      default: return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"><circle cx="12" cy="12" r="8" stroke="${stroke}" stroke-width="1.5"/></svg>`;
    }
  }

  /* ============ Sky canvas (signature visual) ============ */
  const canvas = els.canvas;
  const ctx = canvas.getContext('2d');
  let skyState = { cloudCover:30, precip:'none', isDay:1, sunFrac:0.5, wind:5 };
  let stars = [];
  let particles = [];
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resizeCanvas(){
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    initStars();
  }
  function initStars(){
    stars = [];
    const n = 90;
    for(let i=0;i<n;i++){
      stars.push({
        x: Math.random()*canvas.width,
        y: Math.random()*canvas.height*0.7,
        r: Math.random()*1.4*dpr + 0.3*dpr,
        tw: Math.random()*Math.PI*2
      });
    }
  }
  function lerpColor(a,b,t){
    const ah = parseInt(a.slice(1),16), bh = parseInt(b.slice(1),16);
    const ar = (ah>>16)&255, ag=(ah>>8)&255, ab=ah&255;
    const br = (bh>>16)&255, bg=(bh>>8)&255, bb=bh&255;
    const r = Math.round(ar+(br-ar)*t), g = Math.round(ag+(bg-ag)*t), bl = Math.round(ab+(bb-ab)*t);
    return `rgb(${r},${g},${bl})`;
  }

  function drawSky(t){
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0,0,w,h);

    const isDay = skyState.isDay;
    const sunFrac = skyState.sunFrac; // 0 = sunrise, 1 = sunset-ish progression 0..1 across daylight; we use cos curve
    // Background gradient depends on day/night and a pseudo sun-height
    const sunHeight = isDay ? Math.sin(Math.PI*sunFrac) : 0; // 0..1
    const grad = ctx.createLinearGradient(0,0,0,h);
    if(isDay){
      const top = lerpColor('#1a3a66','#6FA8DC', sunHeight);
      const bottom = lerpColor('#5b7ea0','#cfe3f5', sunHeight);
      grad.addColorStop(0, top);
      grad.addColorStop(1, bottom);
    } else {
      grad.addColorStop(0, '#04060c');
      grad.addColorStop(1, '#0e1830');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0,0,w,h);

    // Stars at night
    if(!isDay){
      ctx.save();
      for(const s of stars){
        const alpha = 0.4 + 0.5*Math.abs(Math.sin(t*0.0006 + s.tw));
        ctx.globalAlpha = alpha * (1 - skyState.cloudCover/130);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI*2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Sun or moon
    const bodyX = w * (0.15 + 0.7*sunFrac);
    const bodyY = isDay ? h*(0.85 - 0.7*sunHeight) : h*0.22;
    if(isDay){
      const r = w*0.045+10;
      const glow = ctx.createRadialGradient(bodyX,bodyY,0,bodyX,bodyY,r*4);
      glow.addColorStop(0,'rgba(244,169,58,0.55)');
      glow.addColorStop(1,'rgba(244,169,58,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(bodyX,bodyY,r*4,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = '#FFD986';
      ctx.beginPath(); ctx.arc(bodyX,bodyY,r,0,Math.PI*2); ctx.fill();
    } else {
      const r = w*0.03+8;
      ctx.save();
      ctx.fillStyle = '#E8ECF1';
      ctx.beginPath(); ctx.arc(bodyX,bodyY,r,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = '#0e1830';
      ctx.beginPath(); ctx.arc(bodyX + r*0.4, bodyY - r*0.3, r*0.85, 0, Math.PI*2); ctx.fill();
      ctx.restore();
    }

    // Clouds (procedural blobs), opacity/count driven by cloudCover
    const coverage = skyState.cloudCover/100;
    const cloudLayers = 1 + Math.round(coverage*3);
    ctx.save();
    for(let i=0;i<cloudLayers;i++){
      const speed = (0.015 + i*0.006) * (1 + skyState.wind/40);
      const baseY = h*(0.18 + i*0.16);
      const drift = (t*speed) % (w+400) - 200;
      for(let j=0;j<4;j++){
        const cx = ((drift + j*(w/3.2) + i*120) % (w+400)) - 200;
        const cy = baseY + Math.sin(j*1.7+i)*18*dpr;
        const scale = (0.7 + 0.5*Math.sin(j+i)) * (w/700);
        ctx.globalAlpha = Math.min(0.85, coverage*1.1) * (isDay?1:0.55);
        ctx.fillStyle = isDay ? '#ffffff' : '#c7d4e6';
        drawCloudBlob(cx,cy,scale*dpr*60);
      }
    }
    ctx.restore();

    // Precipitation particles
    if(skyState.precip !== 'none'){
      updateParticles(w,h,t);
      ctx.save();
      for(const p of particles){
        if(skyState.precip==='rain'){
          ctx.strokeStyle = 'rgba(150,200,255,0.55)';
          ctx.lineWidth = 1.4*dpr;
          ctx.beginPath();
          ctx.moveTo(p.x,p.y);
          ctx.lineTo(p.x - 4*dpr, p.y + 14*dpr);
          ctx.stroke();
        } else if(skyState.precip==='snow'){
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
          ctx.fill();
        } else if(skyState.precip==='storm'){
          ctx.strokeStyle = 'rgba(180,210,255,0.6)';
          ctx.lineWidth = 1.6*dpr;
          ctx.beginPath();
          ctx.moveTo(p.x,p.y);
          ctx.lineTo(p.x - 5*dpr, p.y + 18*dpr);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
  function drawCloudBlob(cx,cy,s){
    ctx.beginPath();
    ctx.ellipse(cx,cy,s*0.6,s*0.36,0,0,Math.PI*2);
    ctx.ellipse(cx-s*0.45,cy+s*0.08,s*0.38,s*0.26,0,0,Math.PI*2);
    ctx.ellipse(cx+s*0.5,cy+s*0.1,s*0.42,s*0.28,0,0,Math.PI*2);
    ctx.fill();
  }
  function updateParticles(w,h,t){
    const target = skyState.precip==='snow' ? 70 : (skyState.precip==='storm'?110:90);
    while(particles.length < target){
      particles.push({ x: Math.random()*w, y: Math.random()*h, r: Math.random()*2*dpr+1, sp: Math.random()*0.5+0.7 });
    }
    while(particles.length > target) particles.pop();
    const fall = skyState.precip==='snow' ? 1.2 : 5.5;
    for(const p of particles){
      p.y += fall*dpr*p.sp;
      p.x -= (skyState.precip==='snow'?0.4:1.6)*dpr*p.sp;
      if(p.y > h){ p.y = -10; p.x = Math.random()*w; }
      if(p.x < -10){ p.x = w+10; }
    }
  }

  let rafId = null;
  function loop(t){
    drawSky(t);
    rafId = requestAnimationFrame(loop);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  rafId = requestAnimationFrame(loop);

  function updateSkyFromData(current, isDay, sunrise, sunset, code, windSpeed){
    skyState.isDay = isDay;
    const fam = wmoInfo(code)[1];
    skyState.precip = (fam==='rain') ? 'rain' : (fam==='snow' ? 'snow' : (fam==='storm' ? 'storm' : 'none'));
    skyState.cloudCover = fam==='sun' ? 5 : fam==='cloud-sun' ? 40 : fam==='cloud' ? 80 : fam==='fog' ? 90 : 65;
    skyState.wind = windSpeed || 5;
    if(isDay && sunrise && sunset){
      const now = Date.now()/1000;
      const sr = new Date(sunrise).getTime()/1000;
      const ss = new Date(sunset).getTime()/1000;
      let frac = (now - sr) / Math.max(1,(ss - sr));
      skyState.sunFrac = Math.min(1, Math.max(0, frac));
    } else {
      skyState.sunFrac = 0.5;
    }
  }

  /* ============ Geocoding (Open-Meteo) ============ */
  const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
  const REVERSE_URL = 'https://geocoding-api.open-meteo.com/v1/search'; // open-meteo geocoding has no reverse; we use BigDataCloud as fallback-free reverse
  let searchTimer = null;
  let activeIndex = -1;
  let lastResults = [];

  els.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const q = els.search.value.trim();
    if(q.length < 2){ hideSuggest(); return; }
    searchTimer = setTimeout(() => doSearch(q), 280);
  });
  els.search.addEventListener('keydown', (e) => {
    const items = els.suggest.querySelectorAll('button');
    if(!items.length) return;
    if(e.key === 'ArrowDown'){ e.preventDefault(); activeIndex = Math.min(items.length-1, activeIndex+1); paintActive(items); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); activeIndex = Math.max(0, activeIndex-1); paintActive(items); }
    else if(e.key === 'Enter'){ if(activeIndex>=0 && lastResults[activeIndex]) selectPlace(lastResults[activeIndex]); }
    else if(e.key === 'Escape'){ hideSuggest(); }
  });
  function paintActive(items){
    items.forEach((b,i) => b.classList.toggle('kbd-active', i===activeIndex));
    if(items[activeIndex]) items[activeIndex].scrollIntoView({block:'nearest'});
  }
  document.addEventListener('click', (e) => {
    if(!els.suggest.contains(e.target) && e.target !== els.search) hideSuggest();
  });
  function hideSuggest(){ els.suggest.classList.remove('show'); activeIndex=-1; }

  async function doSearch(q){
    try{
      const url = `${GEOCODE_URL}?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
      const res = await fetch(url);
      const json = await res.json();
      lastResults = json.results || [];
      activeIndex = -1;
      renderSuggest(lastResults);
    }catch(err){
      renderSuggest([]);
    }
  }
  function renderSuggest(results){
    if(!results.length){
      els.suggest.innerHTML = `<div class="empty">No matches found</div>`;
      els.suggest.classList.add('show');
      return;
    }
    els.suggest.innerHTML = results.map((r,i) => {
      const parts = [r.admin1, r.country].filter(Boolean).join(', ');
      return `<button data-i="${i}" role="option"><span>${escapeHtml(r.name)}</span><span class="sub">${escapeHtml(parts)} · ${r.latitude.toFixed(2)}, ${r.longitude.toFixed(2)}</span></button>`;
    }).join('');
    els.suggest.classList.add('show');
    els.suggest.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => selectPlace(results[+btn.dataset.i]));
    });
  }
  function escapeHtml(s){ return (s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

  function selectPlace(r){
    state.lat = r.latitude; state.lon = r.longitude;
    state.placeName = r.name;
    state.placeAdmin = [r.admin1, r.country].filter(Boolean).join(', ');
    els.search.value = '';
    hideSuggest();
    fetchWeather();
  }

  /* ============ Geolocation ============ */
  els.locateBtn.addEventListener('click', () => {
    if(!navigator.geolocation){ setStatus('Geolocation not supported by this browser.', true); return; }
    els.locateBtn.classList.add('busy');
    setStatus('Requesting your location…');
    navigator.geolocation.getCurrentPosition(async (pos) => {
      state.lat = pos.coords.latitude; state.lon = pos.coords.longitude;
      await reverseLookup(state.lat, state.lon);
      els.locateBtn.classList.remove('busy');
      fetchWeather();
    }, (err) => {
      els.locateBtn.classList.remove('busy');
      setStatus('Location unavailable — try searching for a city instead.', true);
      // fallback default
      defaultLocation();
    }, { enableHighAccuracy:false, timeout:8000, maximumAge:600000 });
  });

  async function reverseLookup(lat, lon){
    try{
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
      const res = await fetch(url);
      const json = await res.json();
      state.placeName = json.city || json.locality || json.principalSubdivision || 'Current location';
      state.placeAdmin = [json.principalSubdivision, json.countryName].filter(Boolean).join(', ');
    }catch(e){
      state.placeName = 'Current location';
      state.placeAdmin = '';
    }
  }

  function defaultLocation(){
    state.lat = 51.5072; state.lon = -0.1276;
    state.placeName = 'London'; state.placeAdmin = 'England, United Kingdom';
    fetchWeather();
  }

  /* ============ Weather fetch (Open-Meteo) ============ */
  const WX_URL = 'https://api.open-meteo.com/v1/forecast';

  async function fetchWeather(){
    if(state.lat==null || state.lon==null) return;
    setStatus('Fetching forecast…');
    els.placeName.textContent = state.placeName || 'Locating…';
    els.placeCoord.textContent = '';
    const params = new URLSearchParams({
      latitude: state.lat, longitude: state.lon,
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl,uv_index,precipitation',
      hourly: 'temperature_2m,weather_code,precipitation_probability',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max,wind_speed_10m_max',
      timezone: 'auto',
      forecast_days: '7'
    });
    try{
      const res = await fetch(`${WX_URL}?${params.toString()}`);
      if(!res.ok) throw new Error('Weather request failed');
      const json = await res.json();
      state.data = json;
      render();
      setStatus('');
    }catch(err){
      setStatus('Could not load weather data. Check your connection and try again.', true);
    }
  }

  /* ============ Unit conversion ============ */
  function c2f(c){ return c*9/5+32; }
  function tempStr(c){
    if(c==null || isNaN(c)) return '--';
    const v = state.unit==='f' ? c2f(c) : c;
    return Math.round(v);
  }
  function unitSuffix(){ return state.unit==='f' ? '°F' : '°C'; }

  els.unitC.addEventListener('click', () => { state.unit='c'; syncUnitButtons(); render(); });
  els.unitF.addEventListener('click', () => { state.unit='f'; syncUnitButtons(); render(); });
  function syncUnitButtons(){
    els.unitC.classList.toggle('active', state.unit==='c');
    els.unitF.classList.toggle('active', state.unit==='f');
  }

  /* ============ Rendering ============ */
  function render(){
    const d = state.data;
    if(!d) return;
    const cur = d.current;
    const [desc, fam] = wmoInfo(cur.weather_code);

    els.placeName.textContent = state.placeName;
    els.placeCoord.textContent = state.placeAdmin ? `· ${state.placeAdmin}` : '';
    els.tempBig.innerHTML = `${tempStr(cur.temperature_2m)}<span class="unit">${unitSuffix()}</span>`;
    els.condition.textContent = desc;
    els.feelsLike.textContent = `Feels like ${tempStr(cur.apparent_temperature)}${unitSuffix()}`;

    if(d.daily && d.daily.temperature_2m_max && d.daily.temperature_2m_max.length){
      els.hiToday.textContent = `${tempStr(d.daily.temperature_2m_max[0])}°`;
      els.loToday.textContent = `${tempStr(d.daily.temperature_2m_min[0])}°`;
    }

    updateSkyFromData(cur, cur.is_day, d.daily?.sunrise?.[0], d.daily?.sunset?.[0], cur.weather_code, cur.wind_speed_10m);

    renderHourly(d);
    renderDaily(d);
    renderDetails(d);

    els.updatedNote.textContent = `Updated ${new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}`;
  }

  function renderHourly(d){
    const times = d.hourly.time;
    const temps = d.hourly.temperature_2m;
    const codes = d.hourly.weather_code;
    const pop = d.hourly.precipitation_probability;
    const now = new Date();
    let startIdx = times.findIndex(t => new Date(t) >= now);
    if(startIdx < 0) startIdx = 0;
    const slice = [];
    for(let i=startIdx; i<startIdx+24 && i<times.length; i++) slice.push(i);

    els.hourlyStrip.innerHTML = slice.map((i, idx) => {
      const dt = new Date(times[i]);
      const label = idx===0 ? 'Now' : dt.toLocaleTimeString([], {hour:'numeric'});
      const fam = wmoInfo(codes[i])[1];
      const p = pop ? pop[i] : 0;
      return `<div class="hour-card ${idx===0?'now':''}">
        <div class="hour-time">${label}</div>
        <div class="hour-icon">${icon(fam,30)}</div>
        <div class="hour-temp">${tempStr(temps[i])}°</div>
        <div class="hour-precip">${p>10 ? p+'%' : ''}</div>
      </div>`;
    }).join('');
  }

  function renderDaily(d){
    const days = d.daily.time;
    const max = d.daily.temperature_2m_max;
    const min = d.daily.temperature_2m_min;
    const codes = d.daily.weather_code;
    const pop = d.daily.precipitation_probability_max;

    const globalMax = Math.max(...max);
    const globalMin = Math.min(...min);
    const span = Math.max(1, globalMax - globalMin);

    const todayStr = new Date().toDateString();

    els.dayList.innerHTML = days.map((day, i) => {
      const dt = new Date(day + 'T12:00:00');
      const isToday = dt.toDateString() === todayStr;
      const name = isToday ? 'Today' : dt.toLocaleDateString([], {weekday:'short'});
      const fam = wmoInfo(codes[i])[1];
      const left = ((min[i]-globalMin)/span)*100;
      const width = (((max[i]-min[i]))/span)*100;
      return `<div class="day-row ${isToday?'today':''}">
        <div class="day-name">${name}</div>
        <div class="day-icon">${icon(fam,24)}</div>
        <div>
          <div class="day-bar-wrap"><div class="day-bar" style="left:${left}%;width:${Math.max(6,width)}%"></div></div>
          ${pop && pop[i]>15 ? `<div class="day-precip">${pop[i]}% precip</div>` : ''}
        </div>
        <div class="day-temps"><span>${tempStr(max[i])}°</span><span class="lo">${tempStr(min[i])}°</span></div>
        <div></div>
      </div>`;
    }).join('');

    els.rangeNote.textContent = `${days.length} days`;
  }

  function windArrow(deg){
    return `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="var(--line)" stroke-width="1"/>
      <g transform="rotate(${deg} 12 12)"><path d="M12 4l3.2 8H8.8z" fill="var(--sky)"/><rect x="11.3" y="11.5" width="1.4" height="7" rx="0.7" fill="var(--sky)"/></g>
      <text x="12" y="3.2" font-size="3" fill="var(--ink-dim)" text-anchor="middle" font-family="IBM Plex Mono">N</text></svg>`;
  }

  function sunArcSVG(sunrise, sunset, nowTs){
    const sr = new Date(sunrise).getTime();
    const ss = new Date(sunset).getTime();
    const frac = Math.min(1, Math.max(0, (nowTs - sr)/(ss-sr)));
    const w = 260, h = 64;
    const x = 10 + frac*(w-20);
    const y = h - 8 - Math.sin(frac*Math.PI)*(h-26);
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <path d="M10 ${h-8} Q ${w/2} ${4} ${w-10} ${h-8}" fill="none" stroke="var(--line)" stroke-width="2"/>
      <path d="M10 ${h-8} Q ${w/2} ${4} ${w-10} ${h-8}" fill="none" stroke="var(--sun)" stroke-width="2"
        stroke-dasharray="${(w-20)*1.57}" stroke-dashoffset="${(w-20)*1.57*(1-frac)}" stroke-linecap="round"/>
      <circle cx="${x}" cy="${y}" r="5" fill="var(--sun)"/>
    </svg>`;
  }

  function renderDetails(d){
    const cur = d.current;
    const daily = d.daily;
    const nowTs = Date.now();
    const sunrise = daily.sunrise[0], sunset = daily.sunset[0];
    const uv = cur.uv_index ?? daily.uv_index_max?.[0] ?? null;
    const uvLabel = uv==null ? '' : uv<3?'Low':uv<6?'Moderate':uv<8?'High':uv<11?'Very high':'Extreme';

    const cards = [
      {
        label: 'Humidity', icon: dropIcon(),
        value: `${Math.round(cur.relative_humidity_2m)}<sup>%</sup>`,
        sub: cur.relative_humidity_2m>70 ? 'Humid' : cur.relative_humidity_2m<30 ? 'Dry' : 'Comfortable'
      },
      {
        label: 'Wind', icon: windIconSmall(),
        value: `${Math.round(state.unit==='f'? cur.wind_speed_10m*0.621371 : cur.wind_speed_10m)}<sup>${state.unit==='f'?'mph':'km/h'}</sup>`,
        custom: `<div class="compass">${windArrow(cur.wind_direction_10m)}</div>`
      },
      {
        label: 'Pressure', icon: gaugeIcon(),
        value: `${Math.round(cur.pressure_msl)}<sup>hPa</sup>`,
        sub: cur.pressure_msl>1020 ? 'High' : cur.pressure_msl<1005 ? 'Low' : 'Normal'
      },
      {
        label: 'UV index', icon: sunIconSmall(),
        value: `${uv==null?'--':Math.round(uv)}`,
        sub: uvLabel
      },
      {
        label: 'Precipitation', icon: dropIcon(),
        value: `${cur.precipitation ?? 0}<sup>mm</sup>`,
        sub: 'Last hour'
      },
      {
        label: 'Sunrise / Sunset', icon: sunIconSmall(),
        custom: `<div class="sun-arc-wrap">${sunArcSVG(sunrise, sunset, nowTs)}</div>
          <div class="day-temps" style="justify-content:space-between;margin-top:2px;">
            <span>${new Date(sunrise).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}</span>
            <span>${new Date(sunset).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}</span>
          </div>`
      }
    ];

    els.detailsGrid.innerHTML = cards.map(c => `
      <div class="detail-card fade-in">
        <div class="detail-label">${c.icon}${c.label}</div>
        ${c.value ? `<div class="detail-value">${c.value}</div>` : ''}
        ${c.sub ? `<div class="detail-sub">${c.sub}</div>` : ''}
        ${c.custom || ''}
      </div>
    `).join('');
  }

  function dropIcon(){ return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3s6 6.5 6 11a6 6 0 1 1-12 0c0-4.5 6-11 6-11z"/></svg>`; }
  function windIconSmall(){ return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 8h12a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h9"/></svg>`; }
  function gaugeIcon(){ return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 16a8 8 0 1 1 16 0M12 16l4-5"/></svg>`; }
  function sunIconSmall(){ return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.4 1.4M19 19l-1.4-1.4M19 5l-1.4 1.4M5 19l1.4-1.4" stroke-linecap="round"/></svg>`; }

  /* ============ Boot ============ */
  function boot(){
    if(navigator.geolocation){
      navigator.geolocation.getCurrentPosition(async (pos) => {
        state.lat = pos.coords.latitude; state.lon = pos.coords.longitude;
        await reverseLookup(state.lat, state.lon);
        fetchWeather();
      }, () => {
        setStatus('Location permission denied — showing London. Search above to change.', true);
        defaultLocation();
      }, { enableHighAccuracy:false, timeout:8000, maximumAge:600000 });
    } else {
      defaultLocation();
    }
  }
  boot();

})();
