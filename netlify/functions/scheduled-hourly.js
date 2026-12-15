/**
 * Tâche planifiée (toutes les heures) :
 * 1. Synchronise les nouvelles vidéos YouTube (flux public) dans l'archive, sans rien supprimer.
 * 2. Passe en « Terminé » les cours publiés dont l'horaire est passé.
 * 3. À l'heure de préparation configurée (heure de France), prépare le brouillon
 *    Mailchimp de l'e-mail du jour. Il n'est programmé automatiquement que si
 *    l'administrateur a explicitement activé les envois réels ET l'envoi quotidien automatique.
 * Chaque étape est isolée : un échec est journalisé sans bloquer les autres.
 */
import { courseTiming, localDateKey, zonedParts, zonedTimeToUtc, TZ_FRANCE } from '../../shared/time.js';
import { getCourses, getSeries, getSettings, log, saveCourses, upsertVideos } from '../lib/data.js';
import { fetchFeed } from '../lib/youtube.js';
import { readJSON, writeJSON } from '../lib/store.js';
import { buildDaily, emailAction, findComm } from '../lib/comms.js';
import { mailchimpConfigured } from '../lib/mailchimp.js';

export async function runHourly(now = new Date()) {
  const report = {};
  try {
    report.videos = await upsertVideos(await fetchFeed());
    await writeJSON('videos-sync-state', { failures: 0, lastOk: now.toISOString() });
  } catch (e) {
    report.videosError = e.message;
    // Panne passagère de YouTube : on ne signale une erreur qu'après 3 heures d'échecs d'affilée
    // (les vidéos manquées sont rattrapées à la synchronisation suivante, le flux contient les 15 dernières).
    const state = (await readJSON('videos-sync-state', null)) || { failures: 0 };
    const failures = (state.failures || 0) + 1;
    await writeJSON('videos-sync-state', { ...state, failures });
    if (failures >= 3) await log('tâche.vidéos.erreur', { error: e.message, failures }, { level: 'error' });
  }

  // Une fois par nuit (3 h, heure de France) : épisodes récents de chaque playlist / série.
  if (zonedParts(now, TZ_FRANCE).hour === 3) {
    try {
      const collected = [];
      for (const s of await getSeries()) {
        if (!s.playlistId) continue;
        try {
          collected.push(...(await fetchFeed({ playlistId: s.playlistId })).map((v) => ({ ...v, seriesId: s.id })));
        } catch {
          /* une playlist indisponible n'empêche pas les autres */
        }
      }
      report.playlists = await upsertVideos(collected);
    } catch (e) {
      report.playlistsError = e.message;
    }
  }

  try {
    const courses = await getCourses();
    let done = 0;
    for (const c of courses) {
      if (c.status === 'published' && courseTiming(c, now) === 'past') {
        c.status = c.replayUrl ? 'replay' : 'done';
        done += 1;
      }
    }
    if (done) await saveCourses(courses);
    report.coursesDone = done;
  } catch (e) {
    report.coursesError = e.message;
  }

  try {
    const settings = await getSettings();
    const hourFrance = zonedParts(now, TZ_FRANCE).hour;
    const today = localDateKey(now);
    const site = (process.env.URL || 'https://lilmod.fr').replace(/\/$/, '');
    if (
      mailchimpConfigured() &&
      // Brouillon quotidien seulement si l'équipe l'a demandé (sinon un brouillon Mailchimp par jour s'accumule)
      (settings.daily.autoPrepare || settings.daily.autoSend) &&
      hourFrance === settings.daily.prepareHour &&
      !(await findComm(`daily:${today}`)) &&
      !(await buildDaily(today, site)).email.empty
    ) {
      const auto = settings.liveSendingEnabled && settings.daily.autoSend;
      const sendAt = zonedTimeToUtc(today, settings.daily.sendTime, TZ_FRANCE).toISOString();
      const record = await emailAction({
        kind: 'daily',
        period: today,
        action: auto ? 'schedule' : 'draft',
        sendAt,
        confirm: auto ? 'ENVOYER' : undefined,
        user: 'tâche planifiée',
        site,
      }).catch(async (e) => {
        await log('tâche.email_quotidien.erreur', { error: e.message }, { level: 'error' });
        return { status: 'failed', error: e.message };
      });
      report.daily = record.status;
    }
  } catch (e) {
    report.dailyError = e.message;
  }
  return report;
}

export default async () => {
  const report = await runHourly();
  return new Response(JSON.stringify(report), { headers: { 'Content-Type': 'application/json' } });
};

export const config = { schedule: '@hourly' };
