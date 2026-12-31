/* Export, backup and restore for both pages, and the list of all sessions. They share this browser's storage, so one file covers everything. Saving to an account is in sync.js. */
window.VisionData = (() => {
  const TESTS = 'sidevision-history-v1', TRAIN = 'visiontraining-v1', LAST = 'vision-last-backup';
  const get = (k, d) => { try{ return JSON.parse(localStorage.getItem(k)) ?? d; }catch(e){ return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const pad = n => String(n).padStart(2,'0'), day = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }, clock = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const when = e => e.ts || e.x && e.x.ts || Date.parse(String(e.d).replace(/\s/g,' ')) || 0;
  const EYE = {left:'Left', right:'Right', both:'Both'};
  function download(text, name, type){ const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  const num = s => { s = String(s); const p = s.match(/\((\d+(?:\.\d+)?)%\)/) || s.match(/\d+(?:\.\d+)?/); return p ? +(p[1] || p[0]) : ''; };
  const NAME = {flash:['Flashing dots','% seen'], fingers:['Count the fingers','% correct'], kinetic:['Moving dot','% of the way out'], search:['Find the number','seconds (lower is better)'], edge:['Push the edge','% right'], limit:['Color at the edge','degrees from the cross']};
  const TRAINING = {map:'Finding the starting spot', good:'Good-side check', train:'Training'}, activity = e => e.kind ? `${TRAINING[e.kind] || e.kind}${e.task === 'stripes' ? ' (stripes)' : ''}` : (NAME[e.m] || [e.m])[0];
  const answers = h => h.kind === 'map' ? h.n+(h.redo || 0)+(h.chkN || 0) : h.n;
  /* every session from both pages, newest first */
  function sessions(){
    const tr = (get(TRAIN, {hist:[]}).hist || []).map(h => { const f = (h.rows || []).filter(r => r.end === 'found'); return {t:h.ts, pc:h.pc || '', what:activity(h), tries:answers(h) || '', result:h.kind === 'map' ? f.length ? `Found: ${f.map(r => `${r.x}° left, ${r.y}° down`).join(' and ')}` : (h.rows || []).length && h.rows.every(r => r.end) ? 'Can tell all the way across' : 'Stopped part-way' : `${Math.round(100*h.ok/h.n)}% right${h.task === 'motion' && h.thr != null ? `, scatter limit ${h.thr}°` : ''}${h.sv ? '' : ' (first version of the exercise)'}`}; });
    const te = get(TESTS, []).map(e => ({t:when(e), pc:e.pc || '', what:`${activity(e)}, ${{left:'left eye', right:'right eye'}[e.e] || 'both eyes'}`, tries:e.x ? e.x.done ? e.x.done.length : e.x.dirs ? e.x.dirs.reduce((a,d) => a+d.n, 0) : (e.x.spots || []).reduce((a,s) => a+s.n, 0) || '' : '', result:String(e.ll)}));
    return [...tr, ...te].sort((a,b) => b.t-a.t);
  }
  function rows(){
    const out = [];
    for (const e of get(TESTS, [])){
      const t = when(e), x = e.x || {}, pc = e.pc || '', base = [t, EYE[e.e] || e.e];
      if (e.m === 'limit' && x.dirs) x.dirs.forEach((d,i) => { if (d.n) out.push([...base, `Color at the edge: ${['left','diagonal','down'][i]}`, d.lim, 'degrees from the cross', '', d.n, `${x.chk} of ${x.chkN}`, `${d.atMax ? 'Reached the edge of the screen. ' : ''}${x.full ? '' : 'Stopped early. '}${x.dist} cm away. Stronger side ${x.cmp[0]} of ${x.cmp[1]} right.`, pc]); });
      else { const n = NAME[e.m] || [e.m,'']; out.push([...base, n[0], num(e.ll), n[1], /\d/.test(e.ot) ? num(e.ot) : '', x.done ? x.done.length : x.counted || '', x.chkN ? `${x.chk} of ${x.chkN}` : '', [e.fp && e.fp !== '—' ? `False taps ${e.fp}.` : '', x.pace ? `Pace ${x.pace}.` : '', x.level && e.m === 'search' ? `Level ${x.level}.` : ''].filter(Boolean).join(' '), pc]); }
    }
    for (const h of get(TRAIN, {hist:[]}).hist || []){
      if (h.kind === 'map'){ const f = (h.rows || []).filter(r => r.end === 'found'), ck = h.chkN ? `${h.chk} of ${h.chkN}` : ''; for (const r of f.length ? f : [null]) out.push([h.ts, 'Both', activity(h), r ? r.x : '', r ? 'degrees left, where guessing starts' : '', '', answers(h) || '', ck, r ? `${r.y} degrees down.` : 'Stopped part-way.', h.pc || '']); continue; }
      const good = h.kind === 'good', nm = `${h.task === 'motion' ? 'Motion' : 'Stripes'} ${good ? 'check, stronger side' : 'training'}`, sp = `Spot ${h.x} degrees out, ${h.y} down.${h.sv ? '' : ' First version of the exercise.'}`, ck = h.chkN ? `${h.chk} of ${h.chkN}` : '';
      out.push([h.ts, 'Both', nm, Math.round(100*h.ok/h.n), '% right', '', h.n, ck, sp, h.pc || '']);
      if (h.task === 'motion' && h.thr != null) out.push([h.ts, 'Both', nm+': scatter limit', h.thr, 'degrees (higher is better)', '', h.n, ck, sp, h.pc || '']);
    }
    return out.sort((a,b) => a[0]-b[0]);
  }
  const cell = v => /[",\n]/.test(v = String(v)) ? `"${v.replace(/"/g,'""')}"` : v, sheet = (lines, name) => download('\ufeff'+lines.map(l => l.map(cell).join(',')).join('\r\n'), `${name}-${day(Date.now())}.csv`, 'text/csv');
  function csv(){
    const r = rows(); if (!r.length) return 'Nothing to export yet.';
    const head = ['Date','Time','Eye','Activity','Result','Unit','Other areas or stronger side','Tries','Numbers read on the cross','Notes','Computer'];
    sheet([head, ...r.map(([t,...c]) => [t ? day(t) : '', t ? clock(t) : '', ...c])], 'vision-results');
    return `Exported ${r.length} rows. Open it in Excel, Numbers or Google Sheets.`;
  }
  /* one line for every single try on the training page. A try is [degrees left (right on the good side), degrees down, spread, shown, answer, ms, note] */
  function tryCsv(list){
    if (!list.length) return 'No single tries saved yet. They are kept from now on.';
    const say = (v, s) => typeof v === 'string' ? v : /stripes/.test(s.activity) ? v < 0 ? 'Up and down' : 'Side to side' : v < 0 ? 'Left' : 'Right';
    sheet([['Date','Time','Activity','Computer','Try','Degrees out','Degrees down','Spread of the dots','Shown','Answer','Right','Seconds to answer','Note'], ...list.map(([s,k,t]) => { const at = Date.parse(s.started), num = typeof t[3] === 'string'; return [day(at), clock(at), s.activity, s.computer || '', k, num ? '' : t[0], num ? '' : t[1], num ? '' : t[2], say(t[3],s), say(t[4],s), t[3] === t[4] ? 'yes' : 'no', (t[5]/1000).toFixed(1), t[6] || '']; })], 'vision-every-try');
    return `Exported ${list.length} tries.`;
  }
  const count = () => get(TESTS, []).length+(get(TRAIN, {hist:[]}).hist || []).length;
  function backup(){
    const n = count(); if (!n) return 'Nothing to back up yet.';
    download(JSON.stringify({kind:'vision-backup', v:2, made:Date.now(), tests:get(TESTS, []), training:get(TRAIN, null)}), `vision-backup-${day(Date.now())}.json`, 'application/json');
    put(LAST, {t:Date.now(), n}); return `Backed up ${n} results. Keep the file somewhere safe, like Google Drive or email.`;
  }
  /* adds what is missing and never removes anything already here */
  async function restore(file){
    let d; try{ d = JSON.parse(await file.text()); }catch(e){ throw new Error('That file is not a backup from this site.'); }
    if (d && d.v === 1 && Array.isArray(d.hist)) d = {kind:'vision-backup', tests:[], training:d};
    if (!d || d.kind !== 'vision-backup' || !Array.isArray(d.tests) || d.training && !Array.isArray(d.training.hist)) throw new Error('That file is not a backup from this site.');
    for (const e of [...d.tests, ...(d.training ? d.training.hist : [])]) delete e.up; /* let the account decide whether it has these */
    const before = count(), join = (a, b, id) => { const s = new Set(a.map(id)); return a.concat(b.filter(v => !s.has(id(v)) && s.add(id(v)))); };
    put(TESTS, join(get(TESTS, []), d.tests, e => `${when(e)}|${e.m}|${e.e}|${e.ll}`).sort((a,b) => when(b)-when(a)));
    if (d.training){ const mine = get(TRAIN, null), last = v => v && v.hist.length ? v.hist[v.hist.length-1].ts : 0, keep = last(mine) >= last(d.training) && mine && mine.spots ? mine : d.training;
      put(TRAIN, {...keep, hist:join(mine ? mine.hist : [], d.training.hist, h => `${h.ts}|${h.kind}|${h.task}`).sort((a,b) => a.ts-b.ts)}); }
    return count()-before;
  }
  function due(){ if (get('vision-account', {}).user) return ''; const l = get(LAST, null), n = count(); return !n || !l ? '' : n > l.n && Date.now()-l.t > 7*864e5 ? `Last backup: ${day(l.t)}. ${n-l.n} new results since then.` : ''; }
  /* wires up three buttons, a file input and a message line */
  function wire(ids){
    const $ = id => document.getElementById(id), msg = $(ids.msg), say = t => { msg.textContent = t; };
    const back = sessionStorage.getItem('vision-restored'); if (back !== null){ sessionStorage.removeItem('vision-restored'); say(+back ? `Restored. ${back} results added.` : 'Everything in that file was already here.'); } else { const d = due(); if (d) say(d); }
    $(ids.csv).addEventListener('click', () => say(csv())); $(ids.save).addEventListener('click', () => say(backup())); $(ids.load).addEventListener('click', () => $(ids.file).click());
    $(ids.file).addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try{ const n = await restore(f); sessionStorage.setItem('vision-restored', n); location.reload(); }catch(err){ say(err.message); } });
  }
  /* Browsers don't report a screen's physical size. MacBook screens are recognised by their resolution; other screens get the most common size
     for theirs. A size picked by hand is remembered for that resolution. */
  const SCREENS = 'vision-screens', MACS = {14.2:['1512x982','1800x1169','1352x878'], 16.2:['1728x1117','2056x1329','1496x967'], 13.6:['1470x956','1280x832'], 15.3:['1710x1107','1920x1243'], 13.3:['1440x900','1280x800'], 16:['1792x1120','2048x1280']};
  function screenInfo(){
    const w = Math.max(screen.width, screen.height), h = Math.min(screen.width, screen.height), key = `${w}x${h}`, mine = get(SCREENS, {})[key], mac = /Mac/.test(navigator.platform) && devicePixelRatio > 1.5 && Object.keys(MACS).find(k => MACS[k].includes(key));
    const diag = mine || +mac || (w >= 3000 ? 32 : w >= 2400 ? 27 : w >= 1900 ? 24 : w >= 1200 ? 14 : 11);
    return {diag, mine:!!mine, sure:!!(mine || mac && key !== '1440x900'), /* 13.3 and 15.4 inch MacBooks both report 1440x900 */
      card:85.6*Math.hypot(w,h)/(diag*25.4)}; /* card = how many pixels 85.6 mm takes up */
  }
  /* a bank card held against the screen gives the true size: card = how many pixels wide it is */
  function setCard(card){ const w = Math.max(screen.width, screen.height), h = Math.min(screen.width, screen.height), m = get(SCREENS, {}); m[`${w}x${h}`] = +(85.6*Math.hypot(w,h)/(card*25.4)).toFixed(2); put(SCREENS, m); }
  function screenPicker(el, changed, card){
    const show = open => { const s = screenInfo(); el.innerHTML = open ? `<b>How big is this screen, corner to corner?</b><div class="seg row" style="margin-top:8px">${[13,14,15,16,24,27,32].map(n => `<button type="button" data-in="${n}">${n} inch</button>`).join('')}${card ? '<button type="button" data-card>Measure with a bank card</button>' : ''}</div>` : `Screen: ${s.sure ? '' : 'about '}${Math.round(s.diag)} inches (${s.mine ? 'set by you' : s.sure ? 'detected' : 'best guess'}). <a href="#" data-ch>Change</a>`; };
    el.addEventListener('click', e => { const b = e.target.closest('[data-in]'); if (b){ const s = screen, m = get(SCREENS, {}); m[`${Math.max(s.width,s.height)}x${Math.min(s.width,s.height)}`] = +b.dataset.in; put(SCREENS, m); show(false); if (changed) changed(); } else if (e.target.closest('[data-card]')){ show(false); card(); } else if (e.target.closest('[data-ch]')){ e.preventDefault(); show(true); } });
    show(false); addEventListener('focus', () => { if (!el.querySelector('[data-in]')) show(false); }); return () => show(false);
  }
  /* which computer and screen, for the list of sessions: "Mac, 14-inch screen" */
  const computer = () => `${/iPhone|iPad/.test(navigator.userAgent) ? 'iPad or iPhone' : /Mac/.test(navigator.platform) ? 'Mac' : /Win/.test(navigator.platform) ? 'Windows' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer'}, ${Math.round(screenInfo().diag)}-inch screen`;
  /* A tab left open keeps running the old page after an update. When someone comes back to it and nothing is going on, load the new one: results are already saved */
  function stayCurrent(busy){
    const quiet = () => !document.hidden && !busy() && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '');
    const look = () => { if (quiet()) fetch(location.pathname, {method:'HEAD', cache:'no-store'}).then(r => { const t = Date.parse(r.headers.get('last-modified')); if (r.ok && t > Date.parse(document.lastModified)+1500 && quiet() && sessionStorage.getItem('vision-page') !== String(t)){ sessionStorage.setItem('vision-page', t); location.reload(); } }).catch(() => {}); };
    addEventListener('focus', look); document.addEventListener('visibilitychange', look); setInterval(look, 18e5);
  }
  return {wire, rows, sessions, tryCsv, activity, computer, when, get, put, stayCurrent, screenInfo, setCard, screenPicker};
})();
