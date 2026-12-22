// Krant-export (docs/coach-logica.md §9a, Krant-export): van een speelavond één prompt plus de foto's, zodat een
// teamgenoot er in ChatGPT een hele krant van laat maken. Alleen feiten uit de data; de krant mag kleuren, niet tellen.
// Heeft common.js, playercard.js, personas.js en pack.js nodig (sessionRanking, bestOfNight, sessionQuote).

const PRESS_SINCE = '13 oktober 2026'; // sinds dan volgen we elke wedstrijd
const pressTime = ts => new Date(ts * 1000).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const pressDay = ts => new Date(ts * 1000).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const strength = gap => gap === null ? '' : gap >= 250 ? 'veel sterkere tegenstander' : gap >= 100 ? 'sterkere tegenstander' : gap <= -100 ? 'zwakkere tegenstander' : 'gelijkwaardige tegenstander';
const pressFileSlug = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Per wedstrijd de highlights: wie scoorde en gaf assists, AI-goals, man of the match, beste rating, de nul.
function pressMatch(m, i) {
  const own = DATA.snapshot?.skillRating, gap = gapOf(m, own);
  const list = (f, unit) => m.players.filter(p => f(p) > 0).sort((a, b) => f(b) - f(a)).map(p => `${proName(p.name)}${f(p) > 1 ? ` (${f(p)})` : ''}`).join(', ');
  const scorers = list(p => p.goals), assists = list(p => p.assists);
  const mom = m.players.filter(p => p.mom).map(p => proName(p.name)), best = [...m.players].filter(p => p.rating !== null).sort((a, b) => b.rating - a.rating)[0];
  const res = m.result === 'W' ? 'gewonnen' : m.result === 'L' ? 'verloren' : 'gelijk';
  const lines = [`Wedstrijd ${i + 1} (${pressTime(m.ts)}, ${typeName(m)}): Frambroos – ${m.opponent.name} ${m.goals}-${m.goalsAgainst}, ${res}.`];
  const about = [strength(gap), m.opponent.skillRating ? `skill rating ${m.opponent.skillRating}` : '', m.opponentPlayers.length ? `${m.opponentPlayers.length} mensen tegen onze ${m.players.length}` : ''].filter(Boolean);
  if (about.length) lines.push(`  Tegenstander: ${about.join(', ')}.`);
  if (scorers) lines.push(`  Goals: ${scorers}.`);
  if ((m.ai?.goals || 0) > 0) lines.push(`  ${m.ai.goals === 1 ? 'Eén goal' : `${m.ai.goals} goals`} van een AI-speler of een eigen doelpunt van de tegenstander (EA maakt dat niet uit elkaar).`);
  if (assists) lines.push(`  Assists: ${assists}.`);
  if (mom.length) lines.push(`  Man of the match: ${mom.join(', ')}.`);
  if (best) lines.push(`  Hoogste rating: ${proName(best.name)} ${f1(best.rating)}.`);
  if (m.goalsAgainst === 0) lines.push('  De nul gehouden.');
  if (m.winnerByDnf) lines.push('  De tegenstander gaf op.');
  return lines.join('\n');
}

// Records sinds we bijhouden: alleen als deze avond er een breekt of evenaart. Ook dieptepunten.
function pressRecords(night, before) {
  const out = [], sessBefore = sessionsOf(before).map(s => s.matches);
  if (sessBefore.length < 3) return out; // de eerste avonden zijn alles een record: dat zegt niets
  const rec = (label, now, prev, fmt, low = false) => { // now/prev: { v, txt }; low = lager is "beter" voor het record
    if (!now || now.v === null || now.v === undefined) return;
    if (!prev) { return; } // zonder eerdere avonden is alles een record: niet melden
    const better = low ? now.v < prev.v : now.v > prev.v, same = now.v === prev.v;
    if (better) out.push(`${label}, nieuw record: ${fmt(now)}. Vorig record: ${fmt(prev)}.`);
    else if (same) out.push(`${label}, record geëvenaard: ${fmt(now)}. Eerder: ${fmt(prev)}.`);
  };
  const maxBy = (items, f) => items.reduce((a, x) => { const v = f(x); return v !== null && (a === null || v > a.v) ? { v, x } : a; }, null);
  const minBy = (items, f) => items.reduce((a, x) => { const v = f(x); return v !== null && (a === null || v < a.v) ? { v, x } : a; }, null);
  const rows = ms => ms.flatMap(m => m.players.map(p => ({ m, p })));
  const pm = r => `${proName(r.p.name)} tegen ${r.m.opponent.name} op ${dayLabel(r.m.ts)}`;
  rec('Meeste goals van één speler in een wedstrijd', maxBy(rows(night), r => r.p.goals), maxBy(rows(before), r => r.p.goals), x => `${x.v}, ${pm(x.x)}`);
  rec('Hoogste rating in een wedstrijd', maxBy(rows(night), r => r.p.rating), maxBy(rows(before), r => r.p.rating), x => `${f1(x.v)}, ${pm(x.x)}`);
  const mm = m => `${m.goals}-${m.goalsAgainst} tegen ${m.opponent.name} op ${dayLabel(m.ts)}`;
  rec('Grootste zege', maxBy(night, m => m.goals - m.goalsAgainst), maxBy(before, m => m.goals - m.goalsAgainst), x => mm(x.x));
  rec('Meeste goals in een wedstrijd', maxBy(night, m => m.goals), maxBy(before, m => m.goals), x => mm(x.x));
  rec('Dieptepunt, zwaarste nederlaag', minBy(night, m => m.goals - m.goalsAgainst), minBy(before, m => m.goals - m.goalsAgainst), x => mm(x.x), true);
  // Per avond.
  const nightOf = ms => ({ ms, W: ms.filter(m => m.result === 'W').length, gf: ms.reduce((a, m) => a + m.goals, 0), ga: ms.reduce((a, m) => a + m.goalsAgainst, 0) });
  const now = nightOf(night), prevNights = sessBefore.map(nightOf), nd = n => dayLabel(n.ms[0].ts);
  rec('Meeste zeges op één avond', { v: now.W, x: now }, maxBy(prevNights, n => n.W), x => `${x.v} op ${nd(x.x)}`);
  rec('Meeste goals op één avond', { v: now.gf, x: now }, maxBy(prevNights, n => n.gf), x => `${x.v} op ${nd(x.x)}`);
  rec('Dieptepunt, meeste tegengoals op één avond', { v: now.ga, x: now }, maxBy(prevNights, n => n.ga), x => `${x.v} op ${nd(x.x)}`);
  const perPlayer = (ms, f) => { const t = new Map(); for (const r of rows(ms)) t.set(r.p.name, (t.get(r.p.name) || 0) + (f(r.p) || 0)); return maxBy([...t], ([, v]) => v); };
  const bestNight = f => maxBy(sessBefore.map(ms => ({ ms, b: perPlayer(ms, f) })).filter(o => o.b), o => o.b.v);
  for (const [label, f] of [['Meeste goals van één speler op één avond', p => p.goals], ['Meeste assists van één speler op één avond', p => p.assists]]) {
    const prev = bestNight(f);
    rec(label, perPlayer(night, f), prev ? { v: prev.v, x: prev.x.b.x, d: dayLabel(prev.x.ms[0].ts) } : null, x => `${x.v}, ${proName(x.x[0])} op ${x.d || dayLabel(night[0].ts)}`);
  }
  // Langste reeks zeges: binnen deze avond tegenover de langste reeks ooit daarvoor.
  const streak = ms => { let best = 0, cur = 0; for (const m of ms) { cur = m.result === 'W' ? cur + 1 : 0; best = Math.max(best, cur); } return best; };
  const sNow = streak(night), sPrev = streak(before);
  if (sNow >= 3 && before.length) rec('Langste reeks zeges', { v: sNow }, { v: sPrev }, x => `${x.v} op rij`);
  return out;
}

// Mijlpalen (carrière bij de club volgens EA): elke 100 goals, assists en wedstrijden en elke 25 keer man of the
// match, gehaald tijdens deze avond; de club elke 100 goals en zeges. De stand op een moment = het totaal van EA nu,
// teruggerekend met de gevolgde wedstrijden ertussen.
function pressMilestones(night, all) {
  const out = [], start = night[0].ts, end = night.at(-1).ts;
  const crossed = (before, after, step) => { const hits = []; for (let k = Math.floor(before / step) + 1; k * step <= after; k++) hits.push(k * step); return hits; };
  const fields = [['goals', p => p.goals, 100, 'goals'], ['assists', p => p.assists, 100, 'assists'], ['gamesPlayed', () => 1, 100, 'wedstrijden'], ['mom', p => p.mom, 25, 'keer man of the match']];
  for (const mem of DATA.members || []) for (const [key, f, step, word] of fields) {
    const later = all.filter(m => m.ts > end).reduce((a, m) => a + m.players.filter(p => p.name === mem.name).reduce((x, p) => x + (f(p) || 0), 0), 0);
    const inNight = night.reduce((a, m) => a + m.players.filter(p => p.name === mem.name).reduce((x, p) => x + (f(p) || 0), 0), 0);
    const after = (mem[key] || 0) - later, before = after - inNight;
    for (const h of crossed(before, after, step)) out.push(key === 'mom' ? `${proName(mem.name)} werd voor de ${h}e keer man of the match bij Frambroos (nu ${after}).` : `${proName(mem.name)} haalde de ${h} ${word} voor Frambroos (nu ${after}).`);
  }
  const s = DATA.snapshot;
  if (s) {
    const snapT = s.takenAt || Infinity;
    const totalAt = (T, f) => s[f.key] + all.filter(m => m.ts > snapT && m.ts <= T).reduce((a, m) => a + f.v(m), 0) - all.filter(m => m.ts > T && m.ts <= snapT).reduce((a, m) => a + f.v(m), 0);
    for (const f of [{ key: 'goals', v: m => m.goals, word: 'clubgoals' }, { key: 'wins', v: m => m.result === 'W' ? 1 : 0, word: 'zeges als club' }]) {
      if (typeof s[f.key] !== 'number') continue;
      const after = totalAt(end, f), before = totalAt(start - 1, f);
      for (const h of crossed(before, after, 100)) out.push(`Frambroos haalde de ${h} ${f.word} (volgens EA).`);
    }
  }
  return out;
}

// Personages: wie de spelers zijn en hoe ze praten (personas.js), zonder het zeldzame extraatje.
// Achtergrond: de biografie zoals Jamal die schreef (de eerste twee alinea's), anders de achtergrond. Uit de stem en de
// kenmerken gaan onze eigen schrijfregels en notities (lengte, cijfers, datums van Jamal) en het zeldzame extraatje.
const PRESS_SKIP = /Jamal|zinnen|\bzin\b|cijfers|percentage|maandbank|ongesteld|Uitgangspunt|telegram|extraatje/i;
const pressClean = t => String(t || '').split(/(?<=[.!?])\s+/).filter(x => x && !PRESS_SKIP.test(x)).join(' ');
function pressPersonas(names) {
  return names.map(n => { const p = typeof PERSONAS !== 'undefined' ? PERSONAS[n] : null; if (!p) return `- ${proName(n)}`;
    const bg = pressClean(p.bio?.tekst?.slice(0, 2).join(' ') || p.achtergrond), voice = pressClean(p.stem);
    const traits = (p.eigenschappen || []).filter(t => !PRESS_SKIP.test(t) && !/^zelden/.test(t)).slice(0, 6).join('; ');
    return `- ${proName(n)}${p.pro && p.pro !== proName(n) ? ` (in de verhalen ${p.pro}; dezelfde speler)` : ''}: ${bg}${voice ? ` Hoe ${proName(n)} praat: ${voice}` : ''}${traits ? ` Kenmerken: ${traits}.` : ''}`; }).join('\n');
}

// De foto's: de deelafbeelding van de avond, de ster (vormfoto als die in vorm is) en de rest van de top drie.
function pressPhotos(s) {
  const ranking = sessionRanking(s.matches).filter(r => r.ok), star = ranking[0], day = dayKey(s.matches[0].ts), list = [];
  list.push({ name: `01-de-avond-${day}.png`, what: 'de uitslag en de rangorde van de avond (deelafbeelding van de app)', blob: () => shareImage(SHARE) });
  if (star) { const src = PlayerCard.photo(star.name) || PlayerCard.portrait(star.name); if (src) list.push({ name: `02-ster-${pressFileSlug(proName(star.name))}${(src.match(/\.(webp|png|jpe?g)/i) || ['.webp'])[0]}`, what: `${proName(star.name)}, de ster van de avond`, src }); }
  ranking.slice(1, 3).forEach((r, i) => { const src = PlayerCard.portrait(r.name); if (src) list.push({ name: `0${i + 3}-plek-${i + 2}-${pressFileSlug(proName(r.name))}${(src.match(/\.(webp|png|jpe?g)/i) || ['.webp'])[0]}`, what: `${proName(r.name)}, plek ${i + 2} van de avond`, src }); });
  return list;
}

function pressPrompt(s) {
  const night = s.matches, all = DATA.allMatches || DATA.matches, before = all.filter(m => m.ts < night[0].ts);
  const sm = summarize(night), ranking = sessionRanking(night), star = bestOfNight(night), quote = sessionQuote(s), snap = DATA.snapshot;
  const names = ranking.map(r => r.name), photos = pressPhotos(s), records = pressRecords(night, before), miles = pressMilestones(night, all);
  const rankLine = (r, i) => { const ps = night.map(m => m.players.find(p => p.name === r.name)).filter(Boolean), sum = f => ps.reduce((a, p) => a + (f(p) || 0), 0);
    return `${r.ok ? `${r.place}.` : '–'} ${proName(r.name)}: rating ${f1(r.rH)} in ${plural(r.n, 'wedstrijd', 'wedstrijden')}, ${plural(sum(p => p.goals), 'goal', 'goals')}, ${plural(sum(p => p.assists), 'assist', 'assists')}${sum(p => p.mom) ? `, ${sum(p => p.mom)}× man of the match` : ''}${r.ok ? '' : ' (speelde minder dan de helft: geen plek)'}`; };
  return `Je bent de hoofdredacteur van De Frambroos Courant, de clubkrant van Frambroos: een Pro Clubs-team in EA Sports FC 27 (PlayStation 5). Maak van de feiten hieronder een complete krant over de speelavond van ${pressDay(night[0].ts)}. Schrijf in het Nederlands, met humor en drama zoals een echte sportkrant.

OPBOUW
1. Voorpagina: grote kop, ondertitel en een openingsartikel over de avond, met de foto van de ster.
2. De ster van de avond: een profiel en een kort interview in de eigen stem van de speler (zie Personages), met de quote van de avond.
3. Wedstrijdverslagen: per wedstrijd, in volgorde, een eigen kop en een kort verslag.
4. Kader Records en mijlpalen.
5. Rapportcijfers: per speler één zin, met de rating van EA als cijfer.
6. Een column en een kleine vaste rubriek (bijvoorbeeld Uit de kleedkamer of het voetbalweerbericht).
Maak er opgemaakte krantenpagina's van (kolommen, koppen, bijschriften) en verwerk de bijgevoegde foto's met een bijschrift.

REGELS
- Gebruik alleen de cijfers en feiten hieronder. Verzin geen doelpunten, minuten, tegenstanders, uitslagen of statistieken.
- Wat we niet weten (in welke minuut, hoe een goal viel) mag je sfeervol kleuren, maar zonder getallen.
- De spelers zijn personages met een eigen achtergrond en stem; houd je daaraan. Noem ze bij hun naam zoals hieronder.
- EA telt AI-spelers niet: wie niet in de lijst staat, was AI.

DE AVOND
${cap(pressDay(night[0].ts))}, ${plural(night.length, 'wedstrijd', 'wedstrijden')}: ${sm.W} gewonnen, ${sm.D} gelijk, ${sm.L} verloren. Goals ${sm.gf}, tegen ${sm.ga}.${snap?.skillRating ? ` Skill rating van de club nu ${snap.skillRating}${snap.currentDivision ? `, divisie ${snap.currentDivision}` : ''}.` : ''}

WEDSTRIJDEN
${night.map(pressMatch).join('\n\n')}

DE STER VAN DE AVOND
${star ? `${proName(star.n)}: gemiddelde rating ${f1(star.v)}, ${plural(star.g, 'goal', 'goals')}, ${plural(star.a, 'assist', 'assists')}${star.mom ? `, ${star.mom}× man of the match` : ''}.` : 'Niemand speelde genoeg wedstrijden voor een ster.'}${quote ? `\nQuote van de avond: „${quote.text}” (${quote.who})` : ''}

RANGORDE VAN DE AVOND (gemiddelde EA-rating; een plek alleen bij minstens de helft van de wedstrijden)
${ranking.map(rankLine).join('\n')}

RECORDS (sinds we bijhouden, ${PRESS_SINCE})
${records.length ? records.map(r => `- ${r}`).join('\n') : '- Geen records gebroken of geëvenaard deze avond.'}

MIJLPALEN (carrière bij Frambroos volgens EA)
${miles.length ? miles.map(r => `- ${r}`).join('\n') : '- Geen mijlpalen deze avond.'}

PERSONAGES
${pressPersonas(names)}

FOTO'S (bijgevoegd)
${photos.map(p => `- ${p.name}: ${p.what}`).join('\n')}

Bron: ${sessionUrl({ ms: night })}`;
}

// De foto's als bestanden (voor delen of downloaden).
async function pressFiles(s) {
  const out = [];
  for (const p of pressPhotos(s)) {
    try { const blob = p.blob ? await p.blob() : await fetch(p.src).then(r => r.ok ? r.blob() : null); if (blob) out.push(new File([blob], p.name, { type: blob.type || 'image/png' })); } catch {}
  }
  return out;
}

// Het scherm (#press-dialog): uitleg, de knoppen en de prompt leesbaar.
function openPress(s) {
  const d = $('#press-dialog'), text = pressPrompt(s), photos = pressPhotos(s);
  const canShareFiles = !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] }));
  d.querySelector('.rd-body').innerHTML = `<h2 id="pr-title">Krant van de avond</h2>
    <p>Voor ChatGPT: de prompt met alle feiten van de avond, en ${plural(photos.length, 'foto', "foto's")}. ${canShareFiles ? 'Met <b>Delen</b> gaat alles in één keer naar de app die je kiest.' : 'Kopieer de prompt, download de foto\'s en zet ze samen in ChatGPT.'}</p>
    <div class="press-actions">
      ${canShareFiles ? '<button type="button" class="press-btn primary" data-pk="share">Delen</button>' : ''}
      <button type="button" class="press-btn${canShareFiles ? '' : ' primary'}" data-pk="copy">Prompt kopiëren</button>
      <button type="button" class="press-btn" data-pk="photos">Foto's downloaden</button>
    </div>
    <ul class="press-photos">${photos.map(p => `<li>${esc(p.name)}<small>${esc(p.what)}</small></li>`).join('')}</ul>
    <textarea class="press-text" readonly rows="14" aria-label="De prompt">${esc(text)}</textarea>`;
  d.querySelector('.press-actions').onclick = async e => {
    const k = e.target.closest('[data-pk]')?.dataset.pk; if (!k) return;
    try {
      if (k === 'copy') { await navigator.clipboard.writeText(text); toast('Prompt gekopieerd'); return; }
      const files = await pressFiles(s);
      if (k === 'share') { try { await navigator.share({ files, text, title: 'De Frambroos Courant' }); } catch (err) { if (err.name !== 'AbortError') { await navigator.clipboard.writeText(text); toast('Delen lukte niet: prompt gekopieerd'); } } return; }
      for (const f of files) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); await new Promise(r => setTimeout(r, 300)); }
      toast(`${plural(files.length, 'foto', "foto's")} gedownload`);
    } catch { toast('Dat lukte niet in deze browser'); }
  };
  dialogFoot(d, null, '');
  d.showModal();
}
