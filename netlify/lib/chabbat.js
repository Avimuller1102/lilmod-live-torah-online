/**
 * Envoi du mercredi « Votre RDV spécial Chabat » : enregistrement de la semaine,
 * lecture des titres YouTube, messages WhatsApp et brouillon Mailchimp.
 */
import { addDaysToKey, zonedTimeToUtc, TZ_ISRAEL } from '../../shared/time.js';
import { makeId } from '../../shared/programme.js';
import { CHABBAT_DEFAULTS, YOUTUBE_CHANNELS, ageInMonths, parachaKey, cleanYoutubeUrl, emailChabbat, formatVideoTitle, nextWednesdayKey, whatsappEcouter, whatsappImprimer, youtubeId } from '../../shared/chabbat.js';
import { previewMergeTags } from '../../shared/messages.js';
import { chabbatSchema, parse } from './schemas.js';
import { readJSON, writeJSON } from './store.js';
import { getSettings, getTeachers, log } from './data.js';
import { FINAL, fetchParasha, findComm, upsertComm } from './comms.js';
import * as mailchimp from './mailchimp.js';
import { searchChannel } from './youtube.js';
import { detectTeacherId } from '../../shared/catalog.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
/** Réglages repris d'une semaine sur l'autre. */
const PERSISTENT = ['sefer', 'seferUrl', 'flashUrl', 'subject'];

/** Mercredi 19h00, heure d'Israël. */
export const sendTimeFor = (date) => zonedTimeToUtc(date, '19:00', TZ_ISRAEL).toISOString();

function render(date, form) {
  const email = emailChabbat(form);
  return {
    date,
    form,
    sendAt: sendTimeFor(date),
    messages: { ecouter: whatsappEcouter(form), imprimer: whatsappImprimer(form) },
    email: { subject: email.subject, html: previewMergeTags(email.html), rawHtml: email.html },
  };
}

export async function getChabbat(dateParam) {
  const date = DATE_RE.test(dateParam || '') ? dateParam : nextWednesdayKey();
  let form = await readJSON(`chabbat-${date}`);
  if (!form) {
    const last = (await readJSON('chabbat-last')) || {};
    form = { ...CHABBAT_DEFAULTS, ...Object.fromEntries(PERSISTENT.filter((k) => k in last).map((k) => [k, last[k]])) };
    form.print = { ...CHABBAT_DEFAULTS.print, author: last.print?.author || CHABBAT_DEFAULTS.print.author };
    form.paracha = await fetchParasha(addDaysToKey(date, 3)).catch(() => '');
  }
  form = { ...CHABBAT_DEFAULTS, ...form };
  return { ...render(date, form), record: (await findComm(`chabbat:${date}`)) || null };
}

export async function saveChabbat({ date, form }, user) {
  if (!DATE_RE.test(date || '')) throw fail('Date invalide.');
  const data = parse(chabbatSchema, form || {});
  data.videos = data.videos.filter((v) => v.url || v.text || v.teacher);
  await writeJSON(`chabbat-${date}`, data);
  await writeJSON('chabbat-last', data);
  await log('chabbat.enregistré', { date }, { user });
  return { ...render(date, data), record: (await findComm(`chabbat:${date}`)) || null };
}

/** Titre d'une vidéo YouTube (sans clé d'API) → ligne mise en forme. */
export async function chabbatVideoInfo({ url }) {
  const id = youtubeId(url);
  if (!id) throw fail('Lien YouTube non reconnu.');
  const clean = cleanYoutubeUrl(url);
  let res;
  try {
    res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(clean)}&format=json`, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw fail('YouTube ne répond pas pour le moment : réessayez, ou écrivez le titre à la main.', 503);
  }
  if (!res.ok) throw fail('Vidéo introuvable ou privée sur YouTube.', 404);
  const { title = '' } = await res.json();
  return { url: clean, title, ...formatVideoTitle(title, { teachers: await getTeachers() }) };
}

/** Brouillon / test / programmation Mailchimp de l'envoi du mercredi. */
export async function chabbatEmail({ date, form, action = 'draft', confirm }, { user, isAdmin }) {
  if (!mailchimp.mailchimpConfigured()) throw fail("Mailchimp n'est pas connecté.", 503);
  const saved = await saveChabbat({ date, form }, user);
  const settings = await getSettings();
  const key = `chabbat:${date}`;
  const existing = await findComm(key);
  if (existing && FINAL.has(existing.status)) throw fail('Cet envoi est déjà programmé ou envoyé : modifiez-le directement dans Mailchimp.', 409);
  if (action === 'schedule') {
    if (!isAdmin) throw fail('Seul un administrateur peut programmer un envoi réel.', 403);
    if (!settings.liveSendingEnabled) throw fail('Les envois réels sont verrouillés (Paramètres).', 403);
    if (confirm !== 'ENVOYER') throw fail('Confirmation requise : saisissez ENVOYER.');
  }
  const { subject, rawHtml: html } = saved.email;
  const record = existing || { id: makeId('com'), key, type: 'chabbat', channel: 'email', label: `RDV spécial Chabat ${date}`, status: 'prepared', createdAt: new Date().toISOString() };
  Object.assign(record, { subject, updatedAt: new Date().toISOString(), user });
  try {
    if (record.campaignId) {
      await mailchimp.updateDraftCampaign(record.campaignId, { subject, previewText: '', html });
    } else {
      const campaign = await mailchimp.createDraftCampaign({
        audienceId: settings.mailchimp.audienceId,
        tag: settings.mailchimp.weeklyTag,
        subject,
        previewText: '',
        html,
        fromName: settings.mailchimp.fromName,
        replyTo: settings.mailchimp.replyTo || settings.contactEmail,
        title: `LILMOD ${key}`,
      });
      record.campaignId = campaign.id;
      record.status = 'draft';
    }
    if (action === 'test') {
      const emails = (settings.mailchimp.testEmails || []).slice(0, 5);
      if (!emails.length) throw fail('Aucune adresse de test configurée (Paramètres).');
      await mailchimp.sendTest(record.campaignId, emails);
      record.status = 'test';
      record.lastTestTo = emails;
    } else if (action === 'schedule') {
      const when = saved.sendAt;
      if (Date.parse(when) < Date.now() + 15 * 60_000) throw fail("L'heure d'envoi (mercredi 19h00 Israël) est déjà passée.");
      await mailchimp.scheduleCampaign(record.campaignId, when);
      record.status = 'scheduled';
      record.scheduledFor = when;
    }
    await upsertComm(record);
    await log(`chabbat.email.${action}`, { date, campaignId: record.campaignId, status: record.status }, { user });
    return { ...saved, record };
  } catch (err) {
    record.lastError = err.message;
    if (!record.campaignId) record.status = 'failed';
    await upsertComm(record);
    throw err;
  }
}

/**
 * Cours sur la paracha, cherchés sur les chaînes LILMOD et Midreshet uniquement.
 * Un cours proposé par enseignant (le plus récent) ; les autres restent visibles en alternatives.
 */
export async function chabbatSuggestions({ paracha }) {
  const key = parachaKey(paracha);
  if (key.length < 2) throw fail('Indiquez le nom de la paracha.');
  const spellings = [...new Set([paracha, key, key.replace(/ts$/, 'tz'), key.replace(/k/g, 'q')])].filter(Boolean);
  const teachers = await getTeachers();
  const found = new Map();
  await Promise.all(
    YOUTUBE_CHANNELS.flatMap((ch) =>
      spellings.map(async (q) => {
        for (const v of await searchChannel(ch.handle, q)) {
          if (found.has(v.id) || !parachaKey(v.title).includes(key)) continue;
          const f = formatVideoTitle(v.title, { teachers });
          found.set(v.id, {
            url: `https://www.youtube.com/watch?v=${v.id}`,
            title: v.title,
            channel: ch.name,
            published: v.published,
            age: ageInMonths(v.published),
            known: !/rabban(it|ith)/i.test(v.title) && Boolean(detectTeacherId(v.title, teachers)),
            teacherId: /rabban(it|ith)/i.test(v.title) ? f.teacher : detectTeacherId(v.title, teachers) || f.teacher,
            teacher: f.teacher,
            text: f.text,
          });
        }
      }),
    ),
  );
  const list = [...found.values()].sort((a, b) => a.age - b.age);
  const seen = new Set();
  for (const v of list) {
    // ★ seulement pour les intervenants de la liste du site, un cours chacun
    v.suggested = v.known && !seen.has(v.teacherId);
    if (v.teacherId) seen.add(v.teacherId);
  }
  return { paracha, results: list.slice(0, 30) };
}
