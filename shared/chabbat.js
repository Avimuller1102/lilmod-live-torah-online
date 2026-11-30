/**
 * « Votre RDV spécial Chabat » — l'envoi du mercredi.
 * À partir de quelques liens (cours YouTube, étude à imprimer), fabrique :
 *  - le message WhatsApp « A écouter ! » (la Paracha en N cours) ;
 *  - le message WhatsApp « A imprimer ! » ;
 *  - l'e-mail Mailchimp habituel (même structure que les envois précédents).
 * Les liens restent seuls sur leur ligne : WhatsApp les rend cliquables, sans doublon.
 */
import { detectTeacherId } from './catalog.js';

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
  let parts = t.split(/\s+[-–—]\s*|\s*[-–—]\s+/).map((s) => s.trim()).filter(Boolean);
  let teacher = '';
  // L'enseignant : le segment qui correspond à un intervenant connu (nom complet repris), sinon un segment « Rav … / Dr … ».
  let idx = teachers.length ? parts.findIndex((x) => detectTeacherId(x, teachers)) : -1;
  if (idx >= 0) teacher = teachers.find((x) => x.id === detectTeacherId(parts[idx], teachers))?.name || parts[idx];
  else if (parts.length > 1) idx = parts.findIndex((x, i) => i < 2 && TITLE_PREFIX.test(x));
  if (idx >= 0 && !teacher) teacher = parts[idx];
  if (idx >= 0 && parts.length > 1) {
    // les petits sigles avant le nom (ex. « HBG ») sont retirés
    parts = parts.filter((x, i) => i !== idx && !(i < idx && /^[A-Z0-9]{2,5}$/.test(x)));
  } else if (idx >= 0) teacher = '';
  parts = parts.map((x) => quotes(unshout(x)));
  let text;
  if (parts.length >= 2 && !/^(paracha|parasha|haftara)/i.test(parts[1]) && !parts.slice(1).join(' ').includes('«')) text = `${parts[0]} : « ${parts.slice(1).join(' – ')} »`;
  else if (parts.length >= 2) text = parts.join(' – ');
  else {
    // « Parachat Vayichlah, Yaakov et Israël » → « Parachat Vayichlah : « Yaakov et Israël » »
    const pm = (parts[0] || '').match(/^((?:haftara|parach\w*|parash\w*)\s+[^\s,:]+)\s*[,:]\s*(.+)$/i);
    text = pm ? `${pm[1]} : « ${pm[2]} »` : parts[0] || '';
  }
  teacher = teacher.replace(/[^\p{L}\p{N}\s.'’-]/gu, '').trim();
  if (date) text = `${text} (${date})`;
  return { teacher, text: text.replace(/« « /g, '« ').replace(/ » »/g, ' »').trim() };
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

const HR = '<tr><td style="padding:18px 0"><div style="border-top:2px solid #E2E2E2;font-size:0;line-height:0">&nbsp;</div></td></tr>';
const BLUE = '#0026FF';
const LOGO = 'https://mcusercontent.com/12371d6fb0a34b49335dcba71/images/be2f6b5a-2c79-b3ff-ef47-1f05b17b4969.jpg';

/** E-mail « Votre RDV spécial Chabat » (structure habituelle de LILMOD). */
export function emailChabbat(form) {
  const f = { ...CHABBAT_DEFAULTS, ...form };
  const p = { ...CHABBAT_DEFAULTS.print, ...(f.print || {}) };
  const list = nonEmptyVideos(f.videos);
  const n = list.length;
  const rows = [];
  rows.push(`<tr><td align="center" style="padding:10px 0 4px"><img src="${LOGO}" width="420" alt="Lilmod-Fr · Torah MiTzion" style="display:block;width:100%;max-width:420px;height:auto"></td></tr>`);
  if (n) {
    rows.push(HR);
    rows.push(`<tr><td style="font-size:16px;line-height:1.5;color:#202020">
<p style="margin:0 0 18px;font-weight:bold;color:${BLUE}">A écouter !</p>
<p style="margin:0 0 22px;font-weight:bold;color:${BLUE}">📖 La Paracha en ${n} Cours – À Vous de Choisir !</p>
<p style="margin:0 0 22px;font-weight:bold">Envie d’approfondir la Paracha de la semaine ?<br>Nous vous proposons ${n} cours, chacun apportant un éclairage unique.<br>Quel cours choisirez-vous cette semaine ?</p>
${list
  .map(
    (v, i) => `<p style="margin:0 0 12px"><strong>${NUMBER_EMOJIS[i] || `${i + 1}.`} ${v.teacher ? `${esc(v.teacher.trim())} – ` : ''}${esc(String(v.text || '').trim())}</strong>${v.url ? `<br>🎥 ${link(cleanYoutubeUrl(v.url))}` : ''}</p>`,
  )
  .join('\n')}
</td></tr>`);
  }
  if (p.url || p.title) {
    rows.push(HR);
    rows.push(`<tr><td style="font-size:16px;line-height:1.5;color:#202020">
<p style="margin:0 0 22px;font-weight:bold;color:${BLUE}">A imprimer !</p>
${parachaLabel(f.paracha) ? `<p style="margin:0 0 16px;font-weight:bold;color:${BLUE}">${esc(parachaLabel(f.paracha))}</p>` : ''}
<p style="margin:0 0 16px">Cette semaine, nous vous proposons une approche inspirante sur notre Paracha pour nourrir votre réflexion :</p>
${p.author ? `<p style="margin:0">📚 <strong>Par ${esc(p.author.trim())}</strong></p>` : ''}
${p.title ? `<p style="margin:0 0 16px"><em>${esc(p.title.trim())}</em></p>` : ''}
${p.url ? `<p style="margin:0">📄 À lire et imprimer ici :<br>👉 ${link(p.url.trim())}</p>` : ''}
</td></tr>`);
  }
  if (String(f.announcement || '').trim()) {
    rows.push(HR);
    rows.push(`<tr><td style="font-size:16px;line-height:1.55;color:#202020">${richText(f.announcement.trim())}</td></tr>`);
  }
  if (f.sefer) {
    rows.push(HR);
    rows.push(`<tr><td style="font-size:19px;line-height:1.5;color:#202020">
<p style="margin:0 0 22px"><strong>👉 Rejoindre la communauté SEFER :</strong><br>${link(f.seferUrl)}</p>
<p style="margin:0 0 8px">💙 Une belle initiative à découvrir et à partager pour faire vivre la lecture en français en Israël !</p>
<p style="margin:0 0 8px">Bonne découverte et bonne lecture !</p>
<p style="margin:0"><strong>L'équipe LILMOD</strong></p>
</td></tr>`);
  }
  rows.push(HR);
  rows.push(`<tr><td style="font-size:16px;line-height:1.5;color:#202020">
<p style="margin:0 0 26px">📲 Rejoignez notre groupe <strong>LILMOD Flash</strong> pour recevoir du contenu exclusif (vidéos, podcasts, articles, interviews) :<br>👉 ${link(f.flashUrl)}</p>
<p style="margin:0 0 14px;font-size:15px;font-weight:bold">Étudier, c’est déjà agir.<br>S’éclairer, c’est résister.<br>Avec vous, dans chaque moment.<br><span lang="he" dir="rtl">שבת שלום</span></p>
<p style="margin:0;font-size:18px"><strong>LILMOD</strong><br><span lang="he" dir="rtl">עם ישראל חי</span></p>
</td></tr>`);

  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(f.subject)}</title>
<style>@media (max-width:620px){.wrap{width:100%!important}.pad{padding-left:18px!important;padding-right:18px!important}}</style></head>
<body style="margin:0;padding:0;background:#FAFAFA;font-family:Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAFAFA"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff"><tr><td class="pad" style="padding:18px 28px 30px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${rows.join('\n')}
</table>
</td></tr></table>
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px"><tr><td align="center" style="padding:22px 20px;font-size:12px;line-height:1.6;color:#656565">
<a href="*|UPDATE_PROFILE|*" style="color:#656565">Gérer mes préférences</a> · <a href="*|UNSUB|*" style="color:#656565">Se désinscrire</a><br>*|LIST:ADDRESSLINE|*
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
