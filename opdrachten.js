// Welke opdrachten bestaan, welke velden ze mogen hebben en hoe ze op het scherm komen.
// Een veld dat hier niet staat, wordt geweigerd: alles wat ondertekend wordt, is ook zichtbaar.
const ROL = { superadmin: 'Superadmin', admin: 'Admin', medewerker: 'Medewerker', gebruiker: 'Gebruiker' };
const jaNee = v => (v ? 'Ja' : 'Nee');
const tekst = (max = 200) => v => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u.test(v);
const bool = v => typeof v === 'boolean';
const rol = v => typeof v === 'string' && Object.hasOwn(ROL, v);
const lijstVan = ok => v => Array.isArray(v) && v.length <= 50 && v.every(ok);
const kaartVan = ok => v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 100
  && Object.entries(v).every(([k, w]) => tekst()(k) && ok(w));
const naamRol = v => ROL[v];

const V = {
  user_id: { ok: tekst(64), stil: true },
  username: { naam: 'Gebruiker', ok: tekst(64) },
  name: { naam: 'Naam', ok: tekst(60) },
  new_username: { naam: 'Nieuwe gebruikersnaam', ok: tekst(64) },
  role: { naam: 'Rol', ok: rol, toon: naamRol },
  admin: { naam: 'Beheerder', ok: bool, toon: jaNee },
  active: { naam: 'Mag aanmelden', ok: bool, toon: jaNee },
  local_only: { naam: 'Enkel op het eigen netwerk', ok: bool, toon: jaNee },
  logout: { naam: 'Overal afmelden', ok: bool, toon: jaNee },
  all_tokens: { naam: 'Ook koppelingen afmelden', ok: bool, toon: jaNee },
  dashboards: { naam: 'Zichtbaar voor', ok: kaartVan(lijstVan(rol)), toon: o => Object.entries(o).map(([k, r]) => `${k}: ${r.map(naamRol).join(', ') || 'niemand'}`).join('\n') || 'Niets beheren' },
  standaard: { naam: 'Beginscherm per rol', ok: o => kaartVan(tekst())(o) && Object.keys(o).every(rol), toon: o => Object.entries(o).map(([r, p]) => `${naamRol(r)}: ${p}`).join('\n') || 'Geen' },
  url_path: { naam: 'Dashboard', ok: tekst() },
  require_admin: { naam: 'Alleen voor beheerders', ok: bool, toon: jaNee },
  actie: { naam: 'Actie', ok: tekst(64) },
  velden: { naam: 'Gegevens', ok: v => v !== null && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v).length <= 1500 && veilig(v), toon: o => Object.entries(o).map(([k, w]) => `${k}: ${typeof w === 'object' ? JSON.stringify(w) : w}`).join('\n') || 'Geen' },
  door: { naam: 'Gevraagd door', ok: tekst(80) },
  enabled: { naam: 'Automatisch bijwerken', ok: bool, toon: jaNee },
  time: { naam: 'Uur', ok: v => typeof v === 'string' && /^\d{1,2}:\d\d(:\d\d)?$/.test(v) },
  categories: { naam: 'Wat', ok: lijstVan(tekst(20)), toon: v => v.join(', ') },
  backup: { naam: 'Eerst een back-up', ok: bool, toon: jaNee },
  entity_id: { naam: 'Update', ok: v => typeof v === 'string' && /^update\.[a-z0-9_]{1,200}$/.test(v) },
  force: { naam: 'Controles overslaan', ok: v => v === true, toon: jaNee },
  restart: { naam: 'Herstarten na de update', ok: bool, toon: jaNee },
  now: { naam: 'Meteen herstarten', ok: bool, toon: jaNee },
};
function veilig(v) {
  if (typeof v === 'string') return v === '' || tekst(500)(v);
  if (v === null || ['number', 'boolean'].includes(typeof v)) return true;
  if (Array.isArray(v)) return v.every(veilig);
  return Object.entries(v).every(([k, w]) => tekst()(k) && veilig(w));
}
const wie = ['user_id', 'username'];
export const SOORTEN = {
  create_user: { titel: 'Nieuwe gebruiker aanmaken', moet: ['name', 'username', 'role'], mag: ['local_only'], wachtwoord: true },
  update_user: { titel: 'Gebruiker aanpassen', moet: wie, mag: ['name', 'new_username', 'admin', 'active', 'local_only'], minstens: 1 },
  set_password: { titel: 'Nieuw wachtwoord maken', moet: wie, mag: ['logout', 'all_tokens'], wachtwoord: true },
  logout_user: { titel: 'Gebruiker overal afmelden', moet: wie, mag: ['all_tokens'] },
  delete_user: { titel: 'Gebruiker verwijderen', moet: wie, mag: [], zwaar: 'De gebruiker kan daarna niet meer aanmelden.' },
  set_role: { titel: 'Rol wijzigen', moet: [...wie, 'role'], mag: [] },
  set_dashboards: { titel: 'Dashboards per rol wijzigen', moet: ['dashboards'], mag: [] },
  set_standaard: { titel: 'Beginscherm per rol wijzigen', moet: ['standaard'], mag: [] },
  set_require_admin: { titel: 'Toegang tot een dashboard wijzigen', moet: ['url_path', 'require_admin'], mag: [] },
  toegang: { titel: 'Deurtoegang wijzigen', moet: ['actie'], mag: ['velden', 'door'] },
  set_auto_update: { titel: 'Automatische updates instellen', moet: [], mag: ['enabled', 'time', 'categories', 'backup'], minstens: 1 },
  skip_update: { titel: 'Update overslaan', moet: ['entity_id'], mag: [] },
  install_update: { titel: 'Update forceren', moet: ['entity_id', 'force'], mag: ['backup', 'restart', 'now'], zwaar: 'De ingebouwde controles worden overgeslagen.' },
  restart: { titel: 'Home Assistant herstarten', moet: [], mag: [] },
  reboot_host: { titel: 'Toestel herstarten', moet: [], mag: [] },
};
const VAST = ['v', 'id', 'type', 'instance_id', 'klant'];

export function lees(o) {
  const fout = t => { throw new Error(t); };
  if (o === null || typeof o !== 'object' || Array.isArray(o) || o.v !== 1) fout('De opdracht is onleesbaar.');
  if (typeof o.id !== 'string' || !/^[A-Za-z0-9_.:-]{1,64}$/.test(o.id)) fout('Het nummer van de opdracht klopt niet.');
  if (!tekst(64)(o.instance_id) || !tekst(120)(o.klant)) fout('Er staat niet bij voor welke klant dit is.');
  if (!Object.hasOwn(SOORTEN, o.type)) fout('Deze soort opdracht is niet gekend.');
  const s = SOORTEN[o.type];
  const eigen = Object.keys(o).filter(k => !VAST.includes(k));
  for (const k of eigen) {
    if (!s.moet.includes(k) && !s.mag.includes(k)) fout(`Er zit een onbekend gegeven in: ${k.slice(0, 40)}`);
    if (!V[k].ok(o[k])) fout(`Dit gegeven klopt niet: ${V[k].naam || k}`);
  }
  for (const k of s.moet) if (!eigen.includes(k)) fout(`Dit gegeven ontbreekt: ${V[k].naam || k}`);
  if (s.minstens && !s.mag.some(k => eigen.includes(k))) fout('Er is niets om aan te passen.');
  const rijen = [['Klant', o.klant]];
  for (const k of [...s.moet, ...s.mag]) if (eigen.includes(k) && !V[k].stil) rijen.push([V[k].naam, String((V[k].toon || (x => x))(o[k]))]);
  const beheer = o.role === 'superadmin' || o.admin === true;
  return { titel: s.titel, rijen, wachtwoord: !!s.wachtwoord, let_op: beheer ? 'Deze persoon krijgt volledige toegang tot de installatie.' : s.zwaar };
}
