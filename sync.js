/* His account. Sign in once on a computer: every session from it is then saved to the account, and every session from other computers shows up here.
   This browser keeps its own copy, so both pages work offline and catch up later. The tables and who can read them: supabase/schema.sql */
window.VisionSync = (() => {
  /* the publishable key is meant to be public: without his login it can read and write nothing */
  const SERVER = 'https://idajgnnwbjocqpmnuckr.supabase.co', KEY = 'sb_publishable_bPWu3gnOKmZ8HMxO3tVy2A_whCNUM9g';
  const TESTS = 'sidevision-history-v1', TRAIN = 'visiontraining-v1', ME = 'vision-account', ASIDE = 'vision-set-aside';
  const {get, put, when, activity, screenInfo} = VisionData;
  const sb = window.supabase ? supabase.createClient(SERVER, KEY, {auth:{storageKey:'vision-login', detectSessionInUrl:false}}) : null;
  const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const me = () => get(ME, {}), note = o => put(ME, {...me(), ...o}); /* user = whose results this browser holds, name = this computer, cursor = how far the download got, cleared = history cleared but not yet in the account */
  const train = () => ({v:1, task:'motion', spots:null, spot:0, hist:[], ...get(TRAIN, {})}), tests = () => get(TESTS, []);
  const ok = r => { if (r.error) throw Object.assign(new Error(r.error.message), {code:r.error.code || '', status:r.status}); return r; };
  let user = null, state = 'start', open = '', why = '', fresh = false; /* open = the form being shown, fresh = no login exists yet */

  /* ---------- sessions: written once, never changed. "up" on a saved result is its name in the account; without it, it still has to be uploaded ---------- */
  const hash = s => { let h = 5381; for (const c of String(s)) h = (h*33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
  const nameOf = e => e.kind ? `${e.ts}-${e.kind}-${e.task}` : `${when(e)}-${e.m}-${e.e}-${hash(e.ll)}`;
  const row = ({up, tries, pc, ...data}) => ({id:nameOf(data), started:new Date(when(data)).toISOString(), activity:activity(data), computer:pc || me().name || null, data, tries:tries && JSON.stringify(tries).length < 190000 ? tries : null});
  const waiting = () => [...train().hist, ...tests()].filter(e => !e.up);
  function sent(ids){
    const mark = list => { let n = 0; for (const e of list) if (!e.up && ids.has(nameOf(e))){ e.up = nameOf(e); e.pc = e.pc || me().name; delete e.tries; n++; } return n; }; /* each single try is kept in the account only, to save room here */
    const t = train(), l = tests(); if (mark(t.hist)) put(TRAIN, t); if (mark(l)) put(TESTS, l);
  }
  const add = rows => sb.from('sessions').upsert(rows, {onConflict:'user_id,id', ignoreDuplicates:true});
  async function upload(){
    const rows = waiting().map(row); let bad = 0;
    for (let i = 0; i < rows.length; i += 40){
      const part = rows.slice(i, i+40), r = await add(part);
      if (r.error && /^2[23]/.test(r.error.code || '')) for (const one of part){ const q = await add([one]); if (q.error && /^2[23]/.test(q.error.code || '')) bad++; else { ok(q); sent(new Set([one.id])); } } /* one result the account won't take must not hold up the others */
      else { ok(r); sent(new Set(part.map(p => p.id))); }
    }
    return bad;
  }
  async function download(){
    const from = me().cursor; let got = 0, last = from;
    for (let i = 0;; i += 500){
      let q = sb.from('sessions').select('id,computer,data,hidden,saved_at').order('saved_at').order('id').range(i, i+499); if (from) q = q.gte('saved_at', new Date(Date.parse(from)-3e5).toISOString()); /* 5 minutes over again, in case two computers saved at once */
      const {data} = ok(await q); got += take(data); if (data.length) last = data[data.length-1].saved_at; if (data.length < 500) break;
    }
    if (last !== from) note({cursor:last}); return got;
  }
  function take(rows){
    const t = train(), key = e => e.up || nameOf(e), T = new Map(t.hist.map(h => [key(h),h])), L = new Map(tests().map(e => [key(e),e])); let nT = 0, nL = 0;
    for (const r of rows){
      const tr = !!r.data.kind, M = tr ? T : L, old = M.get(r.id); if (r.hidden ? !old : old && old.up) continue;
      if (r.hidden) M.delete(r.id); else M.set(r.id, {...r.data, ...(r.computer ? {pc:r.computer} : {}), up:r.id}); if (tr) nT++; else nL++;
    }
    if (nT) put(TRAIN, {...t, hist:[...T.values()].sort((a,b) => a.ts-b.ts)}); if (nL) put(TESTS, [...L.values()].sort((a,b) => when(b)-when(a)).slice(0,1500));
    return nT+nL;
  }

  /* ---------- where he is now: his spots, the chosen exercise, an unfinished search. The newest choice wins, and a computer where nothing was set up never does ---------- */
  const PLACE = ['task','spots','spot','draft','alt'], has = t => t && (t.spots || t.draft) ? 1 : 0, moves = t => (t && t.spots && t.spots.found || []).reduce((a,s) => a+(s.moves || 0), 0);
  const stamp = t => t.at || Math.max(0, t.spots ? t.spots.ts || 0 : 0, t.draft ? t.draft.ts || 0 : 0);
  async function place(){
    const {data:s} = ok(await sb.from('state').select('data,changed_at').maybeSingle()), t = train(), theirs = s ? Date.parse(s.changed_at) : 0, newer = has(t)-has(s && s.data) || stamp(t)-theirs || moves(t)-moves(s && s.data);
    if (newer > 0 && has(t)){
      const at = Math.max(stamp(t), theirs), data = Object.fromEntries(PLACE.filter(k => t[k] !== undefined && t[k] !== null).map(k => [k, t[k]]));
      ok(await sb.from('state').upsert({data, changed_at:new Date(at).toISOString()}, {onConflict:'user_id'})); const now = train(); if ((now.at || 0) < at) put(TRAIN, {...now, at});
    } else if (newer < 0 && s){ put(TRAIN, {v:t.v, task:'motion', spots:null, spot:0, ...s.data, hist:t.hist, at:theirs}); return 1; }
    return 0;
  }

  /* ---------- keeping up ---------- */
  let running = null, again = false, timer = 0, soon = 0, fails = 0;
  const mine = () => sb && user && me().user === user.id;
  function sync(){
    if (!mine() || document.hidden && !running && !waiting().length) return Promise.resolve(false); /* a tab in the background has nothing to do unless something of its own is waiting */ if (running){ again = true; return running; } clearTimeout(timer); clearTimeout(soon);
    if (state !== 'ok' || waiting().length) show('saving');
    return running = (async () => {
      let changed = 0, bad = 0;
      try{
        const c = me().cleared; if (c){ ok(await sb.from('sessions').update({hidden:true}).eq('hidden', false).lte('started', new Date(c).toISOString()).not('data->>m', 'is', null)); note({cleared:null}); }
        bad = await upload(); changed = await download()+await place(); fails = 0; why = bad ? `${many(bad, 'session')} couldn't be saved to the account, and ${bad === 1 ? 'is' : 'are'} only on this computer.` : ''; if (mine()) show('ok');
      }catch(e){ if (mine()){ timer = setTimeout(sync, Math.min(3e5, 15e3*2**fails++)); show('waiting'); } }
      running = null; if (changed) dispatchEvent(new Event('vision-synced')); if (again){ again = false; return sync(); } return state === 'ok';
    })();
  }
  const changed = () => { if (mine()){ if (state === 'ok') show('saving'); clearTimeout(soon); soon = setTimeout(sync, 400); } }; /* the pages call this after saving anything */
  const wake = () => { fails = 0; if (user) sync(); else if (sb) sb.auth.getSession(); }; /* after being offline the login itself may have to be renewed first */
  const cleared = () => { if (mine()){ note({cleared:Date.now()}); sync(); } };

  /* ---------- signing in and out ---------- */
  const computer = () => `${/iPhone|iPad/.test(navigator.userAgent) ? 'iPad or iPhone' : /Mac/.test(navigator.platform) ? 'Mac' : /Win/.test(navigator.platform) ? 'Windows' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer'}, ${Math.round(screenInfo().diag)}-inch screen`;
  const stuff = () => train().hist.length+tests().length+has(train());
  function arrive(){ /* this login is new to this browser */
    if (me().user === user.id) return sync();
    if (me().user && !waiting().length) wipe(); /* the last login's results are safe in its own account */
    if (stuff()) return show('ask'); note({user:user.id, email:user.email, cursor:null, cleared:null}); sync();
  }
  function wipe(){ const {name} = me(); for (const k of [TESTS, TRAIN, ME]) localStorage.removeItem(k); if (name) note({name}); }
  function decide(his){
    if (!his){ const a = get(ASIDE, null) || {tests:[], training:null}, t = train(), old = a.training || {hist:[]}; put(ASIDE, {at:Date.now(), tests:[...a.tests, ...tests()], training:{...(has(t) ? t : old), hist:[...old.hist, ...t.hist]}}); wipe(); } /* set aside, not thrown away */
    else { const t = train(), l = tests(); for (const e of [...t.hist, ...l]) delete e.up; if (t.hist.length || has(t)) put(TRAIN, t); if (l.length) put(TESTS, l); }
    note({user:user.id, email:user.email, cursor:null, cleared:null}); dispatchEvent(new Event('vision-synced')); sync();
  }
  function bringBack(){ /* they were his after all */
    const a = get(ASIDE, null); if (!a) return; const t = train(), l = tests(), known = new Set([...t.hist, ...l].map(e => e.up || nameOf(e))), fresh = list => (list || []).filter(e => !known.has(nameOf(e))).map(({up, ...e}) => e), b = a.training || {hist:[]};
    put(TRAIN, {...(has(b) && (!has(t) || stamp(b) > stamp(t)) ? {...b, at:stamp(b)} : t), hist:[...t.hist, ...fresh(b.hist)].sort((x,y) => x.ts-y.ts)}); put(TESTS, [...l, ...fresh(a.tests)].sort((x,y) => when(y)-when(x)));
    localStorage.removeItem(ASIDE); dispatchEvent(new Event('vision-synced')); sync();
  }
  /* The first login is made right here on the site. The server does that once, and only while there is none: supabase/functions/create-account */
  const maker = (o = {}) => fetch(SERVER+'/functions/v1/create-account', {...o, headers:{apikey:KEY, ...(o.body ? {'content-type':'application/json'} : {})}}).then(async r => ({status:r.status, ...await r.json()}));
  const anyone = () => maker().then(r => { if (typeof r.open === 'boolean' && r.open !== fresh){ fresh = r.open; if (state === 'out' && !open) show('out'); } }).catch(() => {});
  const NET = 'Can\'t reach the account. Check the internet. If it keeps happening, the free Supabase project may be paused.', SHORT = 'Use a password with at least 8 characters.';
  const say = (f, text) => { f.querySelector('[role=status]').textContent = text; f.querySelector('.yes').disabled = /…$/.test(text); };
  function swap(f, text){ const {email, password} = f; bar.innerHTML = ''; show('out'); const g = bar.querySelector('form'); g.email.value = email.value; g.password.value = password.value; say(g, text); return g; } /* the other form, with what was typed */
  async function signIn(f){
    const email = f.email.value.trim(), password = f.password.value; note({name:f.pc.value.trim().slice(0,60) || computer()});
    if (fresh){
      if (password.length < 8) return say(f, SHORT); say(f, 'Creating his account…'); let r; try{ r = await maker({method:'POST', body:JSON.stringify({email, password})}); }catch(e){ return say(f, NET); }
      if (r.status === 409){ fresh = false; return void swap(f, 'His account already exists. Sign in with its email and password.'); }
      if (r.status !== 201) return say(f, r.error === 'short' ? SHORT : r.error === 'missing' ? 'Check the email address.' : r.message ? `Couldn't create it: ${r.message}` : NET); fresh = false;
    }
    say(f, 'Signing in…'); const {data, error} = await sb.auth.signInWithPassword({email, password}); if (!error){ user = data.user; open = ''; return arrive(); }
    say(f, error.code === 'invalid_credentials' ? 'That email or password isn\'t right.' : error.code === 'email_not_confirmed' ? 'This login still has to be confirmed in Supabase.' : error.status ? `Couldn't sign in: ${error.message}` : NET);
  }
  async function newPassword(f){
    if (f.password.value.length < 8) return say(f, SHORT); say(f, 'Saving…'); const {error} = await sb.auth.updateUser({password:f.password.value}); if (!error){ open = ''; why = 'New password saved. Other computers will ask you to sign in again.'; return show(state); }
    say(f, error.code === 'same_password' ? 'That is already the password.' : /reauth|current_password|session/.test(error.code || '') ? 'Sign out, sign in again, and then change it.' : error.status ? `Couldn't change it: ${error.message}` : NET);
  }
  async function signOut(){
    await sync(); if (waiting().length || state !== 'ok'){ why = 'Can\'t sign out yet: some sessions here aren\'t in the account.'; return show(state); }
    user = null; await sb.auth.signOut({scope:'local'}); wipe(); open = ''; show('out'); dispatchEvent(new Event('vision-synced')); /* everything is in the account, so nothing of his stays behind on this computer */
  }

  /* ---------- the bar at the top of both pages ---------- */
  document.head.insertAdjacentHTML('beforeend', `<style>#acct{background:var(--card);border-bottom:1px solid var(--line);font-size:15px;color:var(--ink)}#acct>div{max-width:1180px;margin:0 auto;padding:9px 18px;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
    #acct p{margin:0;flex:1 1 260px}#acct .t{flex:1 1 100%}#acct button{min-height:40px;padding:6px 16px;font-size:15px}#acct .yes{background:var(--acc);color:#15181d;border-color:var(--acc);font-weight:700}#acct .m{color:var(--mute)}#acct form{display:flex;flex-wrap:wrap;gap:10px 12px;align-items:end;flex:1 1 100%;padding-bottom:6px}
    #acct label{display:grid;gap:3px;color:var(--mute);font-size:14px;flex:1 1 200px;max-width:300px}#acct input{font:inherit;font-size:16px;color:var(--ink);background:var(--bg);border:2px solid var(--line);border-radius:10px;padding:8px 10px;min-height:44px}#acct [role=status]{flex:1 1 100%;min-height:0}#acct .pw{display:flex;gap:6px}#acct .pw input{flex:1;min-width:0}#acct .pw button{min-height:44px;padding:6px 12px}#acct ul{margin:4px 0 0;padding-left:20px}@media print{#acct{display:none}}</style>`);
  const bar = document.createElement('div'); bar.id = 'acct'; bar.setAttribute('aria-label', 'His account'); bar.setAttribute('role', 'region'); document.body.prepend(bar);
  const field = made => `<label>${made ? 'New password (8 or more characters)' : 'Password'}<span class="pw"><input name="password" type="password" autocomplete="${made ? 'new-password' : 'current-password'}" required><button type="button" data-do="peek">Show</button></span></label>`;
  function show(s){
    state = s; if (s === 'out' ? open === 'key' : open === 'in') open = ''; if (open && bar.querySelector('form')) return; /* never redraw a form while someone is typing in it */
    const all = [...train().hist, ...tests()], n = all.length, pcs = new Set(all.map(e => e.pc).filter(Boolean)).size, w = waiting().length, a = get(ASIDE, null), left = a && Date.now()-a.at < 7*864e5 ? (a.training || {hist:[]}).hist.length+a.tests.length+has(a.training) : 0, email = esc(user ? user.email : me().email || '');
    bar.innerHTML = '<div>'+(!sb ? '<p>Can\'t load the login. Sessions are saved only in this browser for now.</p>' : s === 'start' ? '<p class="m">&nbsp;</p>'
      : s === 'out' ? open ? `<p><b>${fresh ? 'Create his account.' : 'Sign in to his account.'}</b> <span class="m">${fresh ? 'You do this once. On other computers you just sign in.' : 'You only do this once on each computer. Forgot the password? Click Change password on a computer that is still signed in.'}</span></p><form><label>Email<input name="email" type="email" autocomplete="username" required></label>${field(fresh)}<label>Name for this computer<input name="pc" value="${esc(me().name || computer())}" maxlength="60"></label><button class="yes">${fresh ? 'Create account' : 'Sign in'}</button><span role="status"></span></form>`
        : `<p><b>${me().user ? 'Signed out.' : fresh ? 'No account yet.' : 'Not signed in.'}</b> Sessions are saved only in this browser${w && me().user ? `, and ${many(w, 'session')} will upload after you sign in` : ''}.</p><button class="yes" data-do="open">${fresh ? 'Create his account' : 'Sign in to his account'}</button>`
      : open === 'key' ? `<p><b>Change the password.</b> <span class="m">${email}</span></p><form>${field(true)}<button class="yes">Save</button><button type="button" data-do="shut">Cancel</button><span role="status"></span></form>`
      : s === 'ask' ? `<div class="t"><b>This computer already has ${n ? many(n, 'session') : 'a setup'} from before you signed in. ${n === 1 || !n ? 'Is it' : 'Are they'} his?</b><span class="m"> If you were trying the site out yourself here, choose No.</span><ul class="m">${all.sort((x,y) => when(y)-when(x)).slice(0,5).map(e => `<li>${esc(new Date(when(e)).toLocaleString([], {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}))}: ${esc(activity(e))}</li>`).join('')}${n > 5 ? `<li>and ${n-5} more</li>` : ''}${has(train()) ? '<li>His training spot, or part of finding it</li>' : ''}</ul></div><button class="yes" data-do="his">Yes, add to his account</button><button data-do="nothis">No, leave out</button>`
      : `<p>${s === 'saving' || s === 'ok' && w && !why ? 'Saving to his account…' : s === 'waiting' ? `<b>Can't reach his account right now.</b> ${w ? `${many(w, 'session')} ${w === 1 ? 'is' : 'are'} safe on this computer and will upload by ${w === 1 ? 'itself' : 'themselves'}.` : 'It will try again by itself.'}${fails > 6 ? ' If this goes on, the free Supabase project may be paused.' : ''}` : `<b>Saved to his account.</b> ${many(n, 'session')}${pcs > 1 ? ` from ${pcs} computers` : ''}.`}${why ? ` ${esc(why)}` : ''} <span class="m">${email}</span>${left ? ` <span class="m">${many(left, 'result')} on this computer ${left === 1 ? 'was' : 'were'} left out.</span>` : ''}</p>${left ? '<button data-do="back">Add them after all</button>' : ''}${s === 'waiting' ? '<button data-do="retry">Try now</button>' : '<button data-do="key">Change password</button>'}<button data-do="bye">Sign out</button>`)+'</div>';
  }
  bar.addEventListener('click', e => { const d = e.target.closest('[data-do]'); if (!d) return; ({open(){ open = 'in'; show('out'); bar.querySelector('input').focus(); }, key(){ open = 'key'; show(state); bar.querySelector('input').focus(); }, shut(){ open = ''; show(state); }, peek(){ const i = d.previousElementSibling, hid = i.type === 'password'; i.type = hid ? 'text' : 'password'; d.textContent = hid ? 'Hide' : 'Show'; }, his(){ decide(true); }, nothis(){ decide(false); }, back:bringBack, retry:wake, bye:signOut})[d.dataset.do](); });
  bar.addEventListener('submit', e => { e.preventDefault(); (open === 'key' ? newPassword : signIn)(e.target); });
  show('start'); if (!sb) return {changed(){}, cleared(){}};

  sb.auth.onAuthStateChange((event, s) => setTimeout(() => { /* also hears about signing in or out in another tab */
    const was = user; user = s ? s.user : null; if (!user){ if (was || state === 'start') show(me().user && localStorage.getItem('vision-login') ? 'waiting' : 'out'); if (state === 'out') anyone(); } else if (!was) arrive();
  }, 0));
  addEventListener('online', wake); addEventListener('focus', sync); document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setInterval(() => { if (!document.hidden) sync(); }, 3e5);

  /* every single try from the training page, straight from the account */
  async function eachTry(){
    const out = [];
    for (let i = 0;; i += 100){ const {data} = ok(await sb.from('sessions').select('started,activity,computer,tries').not('tries', 'is', null).order('started').range(i, i+99)); for (const s of data) s.tries.forEach((t,k) => out.push([s,k+1,t])); if (data.length < 100) break; }
    return out;
  }
  return {changed, cleared, sync, eachTry, signedIn:() => !!mine()};
})();
