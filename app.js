import { lees } from './opdrachten.js';
import * as kern from './kern.js';

// Na het bevestigen of annuleren gaat het antwoord achter het hekje terug naar de Work app.
// null = testversie: het resultaat blijft op het scherm.
const TERUG = 'https://work.btechnics.be/iot/ondertekend';
const scherm = document.getElementById('scherm');
document.getElementById('proeflabel').hidden = !!TERUG;

const ICOON = {
  gelukt: 'M5.13 11.32L9.26 15.45L18.83 5.16Q19.92 3.99 21.09 5.08Q21.68 5.62 21.7 6.19Q21.72 6.75 21.17 7.34L10.47 18.84Q10.45 18.86 10.43 18.88Q9.3 20.01 8.17 18.88L2.87 13.58Q2.3 13.02 2.3 12.45Q2.3 11.88 2.87 11.32Q4 10.19 5.13 11.32Z',
  fout: 'M6.63 4.37L12 9.74L17.37 4.37Q17.93 3.8 18.5 3.8Q19.07 3.8 19.63 4.37Q20.76 5.5 19.63 6.63L14.26 12L19.63 17.37Q20.76 18.5 19.63 19.63Q18.5 20.76 17.37 19.63L12 14.26L6.63 19.63Q5.5 20.76 4.37 19.63Q3.8 19.07 3.8 18.5Q3.8 17.93 4.37 17.37L9.74 12L4.37 6.63Q3.24 5.5 4.37 4.37Q5.5 3.24 6.63 4.37Z',
};
ICOON.waarschuwing = null;
// Tekst komt altijd via textContent op het scherm, nooit als html.
function el(naam, inhoud, eig = {}) {
  const e = Object.assign(document.createElement(naam), eig);
  for (const k of [].concat(inhoud ?? [])) e.append(k);
  return e;
}
function melding(soort, titel, uitleg) {
  const m = el('div', [], { className: `melding ${soort}` });
  m.setAttribute('role', soort === 'fout' ? 'alert' : 'status');
  if (ICOON[soort]) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICOON[soort]); s.append(p); m.append(s);
  }
  m.append(el('div', [el('strong', titel), uitleg ? el('p', uitleg) : '']));
  return m;
}
const knop = (tekst, doe, tweede) => el('button', tekst, { type: 'button', className: tweede ? 'tweede' : '', onclick: doe });
const toon = (...d) => { scherm.replaceChildren(...d); scrollTo(0, 0); };
const technisch = o => el('details', [el('summary', 'Technische gegevens'), el('pre', JSON.stringify(o, null, 2))]);
const reden = e => e?.name === 'NotAllowedError' ? ['Niet bevestigd', 'Je hebt geannuleerd of het duurde te lang. Er is niets verstuurd.']
  : ['Dat lukte niet', `Er is niets verstuurd. (${e?.message || e?.name || 'onbekende fout'})`];
// Welke installatie hoorde vorige keer bij deze klantnaam? Een andere is verdacht.
const bekend = () => { try { return new Map(JSON.parse(localStorage.getItem('installaties')) || []); } catch { return new Map(); } };
const onthoud = o => { try { localStorage.setItem('installaties', JSON.stringify([...bekend().set(o.klant, o.instance_id)])); } catch { /* geen opslag: enkel de waarschuwing vervalt */ } };
const bewaard = () => { try { return JSON.parse(localStorage.getItem('proefsleutels')) || []; } catch { return []; } };

async function toonOpdracht(o, terug) {
  let info;
  try { info = lees(o); } catch (e) { return toon(el('h1', 'Deze vraag klopt niet'), melding('fout', 'Bevestigen kan niet', e.message), knop('Naar het begin', begin, true)); }
  let klaar = await kern.bereidVoor(o, info.wachtwoord);
  const ververs = async () => { if (document.body.contains(ja) && !ja.disabled) klaar = await kern.bereidVoor(o, info.wachtwoord); };
  const klok = setInterval(ververs, 60000), zicht = () => document.hidden || ververs();
  document.addEventListener('visibilitychange', zicht);
  const stop = () => { clearInterval(klok); document.removeEventListener('visibilitychange', zicht); };
  const plaats = el('div'), vorige = bekend().get(o.klant);
  const vreemd = vorige && vorige !== o.instance_id ? melding('waarschuwing', 'Andere installatie dan vorige keer', 'Bij deze klantnaam hoorde op dit toestel eerst een andere installatie. Werd die niet vervangen, annuleer dan.') : '';
  const ja = knop('Bevestigen', async () => {
    const k = klaar; ja.disabled = true; ja.textContent = 'Wachten op je bevestiging';
    try {
      const bewijs = await kern.teken(k);
      stop(); onthoud(o);
      if (terug) {
        // Komt iemand terug op deze pagina, dan staat er geen vraag meer die al beantwoord is
        toon(el('h1', 'Bevestigd'), el('p', 'Je mag terug naar de Work app.'));
        location.assign(`${terug}#antwoord=${kern.naarHekje({ id: o.id, ondertekend: bewijs })}`);
      } else await resultaat(o, info, bewijs);
    } catch (e) { plaats.replaceChildren(melding('fout', ...reden(e))); ja.disabled = false; ja.textContent = 'Bevestigen'; ververs(); }
  });
  const nee = knop('Annuleren', () => { stop(); if (terug) location.assign(`${terug}#geannuleerd=${encodeURIComponent(o.id)}`); else begin(); }, true);
  toon(el('h1', `${info.titel} bij ${o.klant}, ben jij dit?`), el('p', 'Kijk na wat er gaat gebeuren. Klopt er iets niet, annuleer dan.'), vreemd,
    el('div', [el('dl', info.rijen.map(([a, b]) => el('div', [el('dt', a), el('dd', b)]))), info.let_op ? melding('waarschuwing', 'Let op', info.let_op) : ''], { className: 'kaart' }),
    plaats, el('div', [ja, nee], { className: 'knoppen' }), technisch(o));
}

async function resultaat(o, info, bewijs) {
  const s = bewaard().find(x => x.id === bewijs.key);
  let m;
  if (!s) m = melding('gelukt', 'Bevestigd', 'Je passkey werkt op dit toestel. Ze is op een ander toestel gemaakt, daarom kan deze testpagina je bevestiging hier niet narekenen.');
  else m = await kern.controleer(bewijs, s.publiek).catch(() => false) ? melding('gelukt', 'Bevestigd en nagerekend', 'Alles klopt. Dit is een test, er is niets verstuurd.')
    : melding('fout', 'De bevestiging klopt niet', 'Maak een foto van dit scherm en stuur ze door.');
  const rest = [];
  if (info.wachtwoord) {
    const p = JSON.parse(new TextDecoder().decode(kern.vanB64(bewijs.payload)));
    const z = await kern.verzegel('proef-' + kern.naarB64(crypto.getRandomValues(new Uint8Array(9))), p.antwoordsleutel, p.id);
    rest.push(el('p', 'De installatie zou nu een wachtwoord maken dat enkel dit toestel kan openen.'), el('div', [knop('Wachtwoord tonen', () => toonWachtwoord(p.id, z)), knop('Naar het begin', begin, true)], { className: 'knoppen' }));
  } else rest.push(el('div', knop('Naar het begin', begin), { className: 'knoppen' }));
  toon(el('h1', 'Gelukt'), m, ...rest, technisch(bewijs));
}

async function toonWachtwoord(id, z) {
  try {
    const w = await kern.open(id, z);
    const kopie = knop('Kopiëren', async () => { try { await navigator.clipboard.writeText(w); kopie.textContent = 'Gekopieerd'; } catch { kopie.textContent = 'Kopiëren lukt niet, selecteer de tekst'; } });
    toon(el('h1', 'Nieuw wachtwoord'), el('p', 'Geef dit zelf door aan de gebruiker. Zet het niet in dezelfde mail als de gebruikersnaam.'), el('p', w, { className: 'wachtwoord' }),
      el('div', [kopie, knop('Klaar', begin, true)], { className: 'knoppen' }));
  } catch {
    toon(el('h1', 'Wachtwoord niet te openen'), melding('fout', 'Dit toestel heeft de sleutel niet', 'Open het op het toestel waarmee je bevestigde, binnen 24 uur. Lukt dat niet, laat dan een nieuw wachtwoord maken.'), knop('Naar het begin', begin, true));
  }
}

const proef = extra => ({ v: 1, id: 'proef-' + crypto.randomUUID(), instance_id: 'proef', klant: 'Testklant', ...extra });
// Een passkey maken geeft geen enkele toegang: ze telt pas als haar publieke sleutel in een versie van Btechnics IOT staat.
function maakKaart(titel) {
  const plaats = el('div');
  const maak = knop('Passkey maken', async () => {
    maak.disabled = true;
    try {
      const s = await kern.maakSleutel('Btechnics bevestigen');
      localStorage.setItem('proefsleutels', JSON.stringify([...bewaard(), s]));
      plaats.replaceChildren(melding('gelukt', 'Passkey gemaakt', 'Ze werkt pas bij klanten na een nieuwe versie van Btechnics IOT.'), technisch(s));
    } catch (e) { plaats.replaceChildren(melding('fout', ...(e?.name === 'NotAllowedError' ? ['Geen passkey gemaakt', 'Je hebt geannuleerd of het duurde te lang. Probeer gerust opnieuw.'] : ['Dat lukte niet', e?.message || 'Onbekende fout']))); }
    maak.disabled = false;
  });
  return el('section', [el('h2', titel), el('p', 'Eén keer, op je Mac. Kies voor iCloud Sleutelhanger, dan staat ze daarna ook op je iPhone.'), plaats, maak], { className: 'kaart' });
}
function nieuweSleutel() {
  toon(el('h1', 'Nieuwe passkey'), el('p', 'Doe dit enkel de eerste keer, of als je je passkey kwijt bent.'), maakKaart('Passkey maken'));
}
function begin() {
  if (TERUG) return toon(el('h1', 'Niets te bevestigen'), el('p', 'Open deze pagina vanuit de Work app.'));
  toon(el('h1', 'Bevestigen instellen'), el('p', 'Maak je passkey en probeer ze uit. Er vertrekt niets naar een klant.'),
    maakKaart('1. Passkey maken'),
    el('section', [el('h2', '2. Een rol wijzigen'), el('p', 'Kijk na wat er staat en bevestig.'), knop('Rol wijzigen proberen', () => toonOpdracht(proef({ type: 'set_role', user_id: 'proef', username: 'jan@voorbeeld.be', role: 'medewerker' })), true)], { className: 'kaart' }),
    el('section', [el('h2', '3. Een gebruiker met wachtwoord'), el('p', 'Na het bevestigen verschijnt een nieuw wachtwoord, enkel op dit toestel.'), knop('Gebruiker aanmaken proberen', () => toonOpdracht(proef({ type: 'create_user', name: 'Jan Voorbeeld', username: 'jan@voorbeeld.be', role: 'superadmin' })), true)], { className: 'kaart' }));
}

async function start() {
  if (window.top !== window.self) return toon(el('h1', 'Niet toegelaten'), el('p', 'Deze pagina werkt niet binnen een andere site.'));
  if (!window.PublicKeyCredential || !window.isSecureContext) return toon(el('h1', 'Deze browser kan dit niet'), el('p', 'Gebruik een recente Safari of Chrome.'));
  kern.ruimOp().catch(() => {});
  if (location.hash === '#nieuwe-sleutel') return nieuweSleutel();
  const [, soort, data] = location.hash.match(/^#(opdracht|verzegeld)=(.*)$/s) || [];
  if (!soort) return begin();
  history.replaceState(null, '', location.pathname);
  let o;
  try { o = kern.vanHekje(data); } catch { return toon(el('h1', 'Deze link is onleesbaar'), el('p', 'Ga terug en probeer opnieuw.')); }
  return soort === 'opdracht' ? toonOpdracht(o, TERUG) : toonWachtwoord(String(o?.id), o?.verzegeld ?? {});
}
addEventListener('hashchange', start);
start();
