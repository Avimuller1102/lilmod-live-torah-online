/**
 * « Votre RDV spécial Chabat » — l'envoi du mercredi.
 * À partir de quelques liens (cours YouTube, étude à imprimer), fabrique :
 *  - le message WhatsApp « A écouter ! » (la Paracha en N cours) ;
 *  - le message WhatsApp « A imprimer ! » ;
 *  - l'e-mail Mailchimp habituel (même structure que les envois précédents).
 * Les liens restent seuls sur leur ligne : WhatsApp les rend cliquables, sans doublon.
 */
import { detectTeacherId } from './catalog.js';

/** Chaînes où chercher les cours (uniquement celles de LILMOD et de la Midreshet). */
export const YOUTUBE_CHANNELS = [
  { handle: '@Lilmodfr', name: 'LILMOD' },
  { handle: '@midreshetyehouda7154', name: 'Midreshet Yehouda' },
  { handle: '@midreshetyehouda-manitou', name: 'Midreshet Yehouda-Manitou' },
];

/** Clé de comparaison tolérante d'un nom de paracha : Miqets / Miketz / Mikets → « mikets ». */
export function parachaKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^(parach\w*|parash\w*)\s+/, '')
    .replace(/q/g, 'k')
    .replace(/tz/g, 'ts')
    .replace(/sh/g, 'ch')
    .replace(/[^a-z]/g, '');
}

/** Âge approximatif en mois d'un texte YouTube « il y a 3 ans / 11 mois / 2 semaines ». */
export function ageInMonths(published) {
  const m = String(published || '').match(/(\d+)\s*(a|an|ans|m|mois|sem|semaines?|j|jours?|h|heures?)\b/i);
  if (!m) return 999;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  return u.startsWith('a') ? n * 12 : u === 'm' || u.startsWith('mois') ? n : 0;
}

export const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

export const CHABBAT_DEFAULTS = {
  paracha: '',
  videos: [],
  print: { url: '', author: 'Haim Rotenberg', title: '' },
  announcement: '',
  sefer: true,
  seferUrl: 'https://chat.whatsapp.com/EjR8x4UZ9OiBw9plkVgEAD',
  flashUrl: 'https://chat.whatsapp.com/Fcl0fJAqPuP1I765es4oLq',
  subject: 'Votre RDV spécial Chabat',
  insta: { hook: '', subtitle: '', verseHe: '', verseFr: '', quote: '', testimonial: 0 },
};

const TITLE_PREFIX = /^(rav|rabbi|rabbanit|dr\.?|docteur|prof\.?|professeur|mme|madame|m\.|monsieur)\s/i;

/** Identifiant d'une vidéo YouTube (watch, youtu.be, live, shorts, embed), ou ''. */
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}

/** Lien YouTube propre : https://www.youtube.com/watch?v=ID (sans paramètres de suivi). */
export function cleanYoutubeUrl(url) {
  const id = youtubeId(url);
  return id ? `https://www.youtube.com/watch?v=${id}` : String(url || '').trim();
}

/**
 * Titre YouTube → { teacher, text } au format habituel :
 * « Rav Fiszon - Paracha Vayichlah - Yaakov et Israël - 16.11.21 »
 *   → teacher « Rav Fiszon », text « Paracha Vayichlah : « Yaakov et Israël » (16.11.21) »
 */
/** « PARACHAT HACHAVOUA » → « Parachat Hachavoua » (seulement les mots tout en majuscules). */
const SMALL = new Set(['et', 'de', 'du', 'des', 'la', 'le', 'les', 'à', 'au', 'aux', 'en', 'sur', 'pour', 'ou', 'un', 'une']);
const unshout = (s) =>
  s.replace(/\p{Lu}{2,}[\p{L}'’]*/gu, (w, offset) => {
    if (w !== w.toUpperCase()) return w;
    const low = w.toLowerCase();
    return offset > 0 && SMALL.has(low) ? low : w.charAt(0) + low.slice(1);
  });
const quotes = (s) => s.replace(/\s*"([^"]+)"/g, ' « $1 »').replace(/\s{2,}/g, ' ').trim();

export function formatVideoTitle(title, { teachers = [] } = {}) {
  let t = String(title || '').replace(/\s+/g, ' ').trim();
  let date = '';
  const dm = t.match(/[\s\-–—(]*\(?(\d{1,2}[./]\d{1,2}[./]\d{2,4})\)?\s*$/);
  if (dm) {
    date = dm[1].replace(/\//g, '.');
    t = t.slice(0, dm.index).replace(/[\s\-–—]+$/, '').trim();
  }
  t = t.replace(/[`´]/g, '’');
  let parts = t
    .split(/\s+[-–—]\s*|\s*[-–—]\s+|-(?=(?:parach|parash|haftar)\w*\s)|(?<=\b(?:parach\w*|parash\w*|haftara)\s+[^\s-]+)-(?=\S)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  let teacher = '';
  // L'enseignant : le segment qui correspond à un intervenant connu (nom complet repris), sinon un segment « Rav … / Dr … ».
  // Une Rabbanit n'est jamais confondue avec le Rav du même nom.
  const rabbanit = parts.findIndex((x) => /^rabban(it|ith)\b/i.test(x));
  let idx = rabbanit >= 0 ? -1 : teachers.length ? parts.findIndex((x) => detectTeacherId(x, teachers)) : -1;
  if (rabbanit >= 0) {
    teacher = parts[rabbanit].replace(/(^|\s)(\p{Ll})/gu, (m, sp, l) => sp + l.toUpperCase());
    idx = rabbanit;
  }
  if (idx >= 0 && rabbanit < 0) teacher = teachers.find((x) => x.id === detectTeacherId(parts[idx], teachers))?.name || parts[idx];
  else if (parts.length > 1) idx = parts.findIndex((x, i) => i < 2 && TITLE_PREFIX.test(x));
  if (idx >= 0 && !teacher) teacher = parts[idx];
  if (idx >= 0 && parts.length > 1) {
    // les petits sigles avant le nom (ex. « HBG ») sont retirés
    parts = parts.filter((x, i) => i !== idx && !(i < idx && /^[A-Z0-9]{2,5}$/.test(x)));
  } else if (idx >= 0) teacher = '';
  parts = parts.map((x) => quotes(unshout(x)));
  // Format court habituel des messages : seulement le sujet du cours, entre guillemets (sans paracha ni date).
  const label = /^(?:cours sur (?:la )?)?(?:haftara|parach\w*|parash\w*)\b/i;
  let sujet;
  const cite = parts.join(' – ').match(/«\s*([^»]+?)\s*»/);
  if (cite) sujet = cite[1];
  else if (parts.length >= 2 && label.test(parts[0]) && !label.test(parts[1])) sujet = parts.slice(1).join(' – ');
  else if (parts.length === 1) {
    const pm = parts[0].match(/^(?:haftara|parach\w*|parash\w*)\s+[^\s,:]+\s*[,:]\s*(.+)$/i);
    sujet = pm ? pm[1] : parts[0];
  } else sujet = parts.join(' – ');
  teacher = teacher.replace(/[^\p{L}\p{N}\s.'’-]/gu, '').trim();
  sujet = sujet.replace(/^["“”«»\s]+|["“”«»\s]+$/g, '').replace(/\s*([?!:;])/g, ' $1').replace(/\s{2,}/g, ' ').trim();
  sujet = sujet.charAt(0).toUpperCase() + sujet.slice(1);
  return { teacher, text: sujet ? `« ${sujet} »` : '', date };
}

const nonEmptyVideos = (videos) => (videos || []).filter((v) => v && (v.url || v.text || v.teacher));
const parachaLabel = (p) => {
  const v = String(p || '').trim();
  return !v ? '' : /^parach|^parash/i.test(v) ? v : `Parachat ${v}`;
};

/** Message WhatsApp « A écouter ! ». */
export function whatsappEcouter(form) {
  const f = { ...CHABBAT_DEFAULTS, ...form };
  const list = nonEmptyVideos(f.videos);
  const n = list.length;
  const lines = [
    '*A écouter !*',
    '',
    `📖 *La Paracha en ${n} Cours – À Vous de Choisir !*`,
    '',
    'Envie d’approfondir la Paracha de la semaine ?',
    `Nous vous proposons ${n} cours, chacun apportant un éclairage unique.`,
    'Quel cours choisirez-vous cette semaine ?',
    '',
  ];
  list.forEach((v, i) => {
    lines.push(`${NUMBER_EMOJIS[i] || `${i + 1}.`} ${v.teacher ? `*${v.teacher.trim()}* – ` : ''}${String(v.text || '').trim()}`);
    if (v.url) lines.push(`🎥 ${cleanYoutubeUrl(v.url)}`);
    lines.push('');
  });
  lines.push('📲 Rejoignez notre groupe *LILMOD Flash* pour recevoir du contenu exclusif (vidéos, podcasts, articles, interviews) :');
  lines.push(`👉 ${f.flashUrl}`);
  return lines.join('\n');
}

/** Message WhatsApp « A imprimer ! ». */
export function whatsappImprimer(form) {
  const f = { ...CHABBAT_DEFAULTS, ...form };
  const p = { ...CHABBAT_DEFAULTS.print, ...(f.print || {}) };
  const lines = ['*A imprimer !*', ''];
  if (parachaLabel(f.paracha)) lines.push(`_${parachaLabel(f.paracha)}_`, '');
  lines.push('Cette semaine, nous vous proposons une approche inspirante sur notre Paracha pour nourrir votre réflexion :', '');
  if (p.author) lines.push(`📚 Par _${p.author.trim()}_`);
  if (p.title) lines.push(p.title.trim());
  lines.push('', '📄 À lire et imprimer ici :', `👉 ${String(p.url || '').trim()}`, '');
  lines.push('📲 Rejoignez notre groupe *LILMOD Flash* pour recevoir du contenu exclusif (vidéos, podcasts, articles, interviews) :');
  lines.push(`👉 ${f.flashUrl}`);
  return lines.join('\n');
}

/* --------------------------------- E-mail --------------------------------- */

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const link = (url) => `<a href="${esc(url)}" style="color:#007C89;text-decoration:underline;word-break:break-all">${esc(url)}</a>`;
/** Texte libre → HTML : liens cliquables, *gras*, _italique_, retours à la ligne. */
function richText(text) {
  return esc(text)
    .replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#007C89;text-decoration:underline;word-break:break-all">${u}</a>`)
    .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>');
}

const NAVY = '#0F1E36';
const GOLD = '#9A722B';
const GOLD_LIGHT = '#E8C76D';
const LOGO = 'https://mcusercontent.com/12371d6fb0a34b49335dcba71/images/be2f6b5a-2c79-b3ff-ef47-1f05b17b4969.jpg';
const button = (href, label, bg, size = 15) =>
  `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:#ffffff;text-decoration:none;font-weight:bold;font-size:${size}px;line-height:1;padding:13px 22px;border-radius:24px">${label}</a>`;
const eyebrow = (t) => `<p style="margin:0 0 6px;font-size:12px;font-weight:bold;letter-spacing:2.5px;text-transform:uppercase;color:${GOLD}">${t}</p>`;
const h2 = (t) => `<p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:1.25;color:${NAVY}">${t}</p>`;
const section = (inner, pad = '28px 28px 8px') => `<tr><td class="pad" style="background:#ffffff;padding:${pad}">${inner}</td></tr>`;

/** Carte d'un cours : miniature YouTube cliquable, intervenant, titre, bouton. */
function videoCard(v, i) {
  const id = youtubeId(v.url);
  const url = v.url ? cleanYoutubeUrl(v.url) : '';
  const thumb = id
    ? `<a href="${esc(url)}" style="display:block;text-decoration:none"><img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" width="160" alt="" style="display:block;width:160px;max-width:100%;height:auto;border-radius:10px;border:0"></a>`
    : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;background:#FBF7EE;border:1px solid #EADFC8;border-radius:14px"><tr>
${thumb ? `<td class="thumb" width="176" valign="top" style="padding:14px 0 14px 14px">${thumb}</td>` : ''}
<td class="txt" valign="top" style="padding:14px 16px">
<p style="margin:0;font-size:13px;font-weight:bold;color:${GOLD}">${NUMBER_EMOJIS[i] || `${i + 1}.`} ${v.teacher ? esc(v.teacher.trim()) : ''}</p>
<p style="margin:6px 0 12px;font-size:16px;line-height:1.4;font-weight:bold;color:#202020">${esc(String(v.text || '').trim())}</p>
${url ? button(url, '▶ Regarder', '#E62117', 14) : ''}
</td></tr></table>`;
}

/** E-mail « Votre RDV spécial Chabat » (structure habituelle de LILMOD, présentation en cartes). */
export function emailChabbat(form) {
  const f = { ...CHABBAT_DEFAULTS, ...form };
  const p = { ...CHABBAT_DEFAULTS.print, ...(f.print || {}) };
  const list = nonEmptyVideos(f.videos);
  const n = list.length;
  const par = parachaLabel(f.paracha);
  const rows = [];

  // En-tête : logo + bandeau
  rows.push(`<tr><td align="center" style="background:#ffffff;border-radius:18px 18px 0 0;padding:22px 28px 10px"><img src="${LOGO}" width="300" alt="Lilmod-Fr · Torah MiTzion" style="display:block;width:100%;max-width:300px;height:auto"></td></tr>`);
  rows.push(`<tr><td align="center" class="pad" style="background:${NAVY};background-image:linear-gradient(140deg,#0F1E36 0%,#172C4D 60%,#0A1426 100%);padding:26px 28px 24px">
<p style="margin:0;font-size:12px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;color:${GOLD_LIGHT}">Votre RDV spécial Chabat</p>
<p style="margin:10px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.2;color:#ffffff">${par ? esc(par) : 'Chabat Chalom'}</p>
<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:#D6DEEA">${n ? `${n} cours à écouter` : ''}${n && (p.url || p.title) ? ' · ' : ''}${p.url || p.title ? 'une étude à imprimer' : ''}</p>
</td></tr>
<tr><td style="height:5px;background:#CFA653;background-image:linear-gradient(90deg,#9A722B,#E8C76D,#9A722B);font-size:0;line-height:0">&nbsp;</td></tr>`);

  if (n) {
    rows.push(section(`${eyebrow('A écouter !')}${h2(`📖 La Paracha en ${n} Cours – À Vous de Choisir !`)}
<p style="margin:12px 0 20px;font-size:16px;line-height:1.6;color:#3a3a3a">Envie d’approfondir la Paracha de la semaine ? Nous vous proposons ${n} cours, chacun apportant un éclairage unique. <strong>Quel cours choisirez-vous cette semaine ?</strong></p>
${list.map(videoCard).join('\n')}`));
  }

  if (p.url || p.title) {
    rows.push(section(`${eyebrow('A imprimer !')}${h2(`📄 ${par ? esc(par) : 'Notre étude de la semaine'}`)}
<p style="margin:12px 0 16px;font-size:16px;line-height:1.6;color:#3a3a3a">Cette semaine, nous vous proposons une approche inspirante sur notre Paracha pour nourrir votre réflexion :</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${NAVY};border-radius:14px"><tr><td style="padding:22px 22px 24px">
${p.title ? `<p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.35;color:#ffffff">${esc(p.title.trim())}</p>` : ''}
${p.author ? `<p style="margin:8px 0 0;font-size:14px;color:${GOLD_LIGHT}">📚 Par ${esc(p.author.trim())}</p>` : ''}
${p.url ? `<p style="margin:18px 0 0">${button(p.url.trim(), '📄 Lire et imprimer', '#CFA653')}</p>` : ''}
</td></tr></table>`));
  }

  if (String(f.announcement || '').trim()) {
    rows.push(section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF8E6;border:1px solid #F0D9A0;border-radius:14px"><tr><td style="padding:20px 22px;font-size:16px;line-height:1.6;color:#202020">${richText(f.announcement.trim())}</td></tr></table>`));
  }

  rows.push('<!--lilmod:extras-->');

  // Communautés : SEFER et LILMOD Flash
  const community = [];
  if (f.sefer) {
    community.push(`<p style="margin:0;font-size:16px;line-height:1.5;color:#202020"><strong>📚 La communauté SEFER</strong><br><span style="color:#5f6670">Une belle initiative à découvrir et à partager pour faire vivre la lecture en français en Israël !</span></p>
<p style="margin:12px 0 22px">${button(f.seferUrl, 'Rejoindre SEFER', '#25D366', 14)}</p>`);
  }
  community.push(`<p style="margin:0;font-size:16px;line-height:1.5;color:#202020"><strong>📲 Le groupe LILMOD Flash</strong><br><span style="color:#5f6670">Du contenu exclusif : vidéos, podcasts, articles, interviews.</span></p>
<p style="margin:12px 0 0">${button(f.flashUrl, 'Rejoindre LILMOD Flash', '#25D366', 14)}</p>`);
  rows.push(section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #EFE7D6"><tr><td style="padding:24px 0 4px">${community.join('\n')}</td></tr></table>`, '8px 28px 24px'));

  // Signature
  rows.push(`<tr><td align="center" class="pad" style="background:${NAVY};border-radius:0 0 18px 18px;padding:26px 28px">
<p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:1.6;color:#ffffff">Étudier, c’est déjà agir.<br>S’éclairer, c’est résister.<br>Avec vous, dans chaque moment.</p>
<p style="margin:14px 0 0;font-size:22px;color:${GOLD_LIGHT}" lang="he" dir="rtl">שבת שלום</p>
<p style="margin:10px 0 0;font-size:13px;font-weight:bold;letter-spacing:2px;color:${GOLD_LIGHT}">L'ÉQUIPE LILMOD · <span lang="he" dir="rtl">עם ישראל חי</span></p>
</td></tr>`);

  const preheader = [n ? `La Paracha en ${n} cours` : '', p.title ? `à imprimer : ${p.title}` : ''].filter(Boolean).join(' · ');
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(f.subject)}</title>
<style>@media (max-width:620px){.wrap{width:100%!important}.pad{padding-left:18px!important;padding-right:18px!important}.thumb,.txt{display:block!important;width:auto!important}.thumb{padding:14px 14px 0!important}.thumb img{width:100%!important}}</style></head>
<body style="margin:0;padding:0;background:#F7F3EC;font-family:Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F3EC"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px">
${rows.join('\n')}
</table>
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px"><tr><td align="center" style="padding:20px;font-size:12px;line-height:1.6;color:#7a7f87">
<a href="*|UPDATE_PROFILE|*" style="color:#7a7f87">Gérer mes préférences</a> · <a href="*|UNSUB|*" style="color:#7a7f87">Se désinscrire</a><br>*|LIST:ADDRESSLINE|*
</td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject: f.subject || CHABBAT_DEFAULTS.subject, html };
}

/** Prochain mercredi (ou aujourd'hui si mercredi) au format AAAA-MM-JJ, en heure d'Israël. */
export function nextWednesdayKey(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' }).formatToParts(now).map((x) => [x.type, x.value]));
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  const d = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  d.setUTCDate(d.getUTCDate() + ((3 - wd + 7) % 7));
  return d.toISOString().slice(0, 10);
}
