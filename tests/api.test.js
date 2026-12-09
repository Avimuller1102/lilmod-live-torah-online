import test from 'node:test';
import assert from 'node:assert/strict';

process.env.LILMOD_STORE = 'memory';
process.env.ADMIN_PASSWORD = 'mot-de-passe-de-test-123';
process.env.URL = 'https://lilmod.fr';
delete process.env.MAILCHIMP_API_KEY;

const { default: admin } = await import('../netlify/functions/admin.js');
const { default: api } = await import('../netlify/functions/api.js');
const { runHourly } = await import('../netlify/functions/scheduled-hourly.js');
const { weekOf, addDaysToKey } = await import('../shared/time.js');

/* Faux réseau : YouTube, Hebcal et Mailchimp simulés, rien ne sort réellement. */
const mailchimpCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes('youtube.com/feeds') && u.includes('playlist_id=')) return new Response('<feed></feed>');
  if (u.includes('youtube.com/feeds')) {
    return new Response(`<feed><entry><yt:videoId>abc123def45</yt:videoId><title>Rav Menahem Akerman - Tefila : la Amida. Episode 4</title><published>2026-11-14T18:03:50+00:00</published><media:description>Cours</media:description></entry></feed>`);
  }
  if (u.includes('youtube.com/oembed')) return new Response(JSON.stringify({ title: 'Rav Fiszon- Parachat Vayichlah, Yaakov et Israël- 16.11.21' }));
  if (u.includes('hebcal.com')) return new Response(JSON.stringify({ items: [{ category: 'parashat', title: 'Parachat Vayetzei' }] }));
  if (u.includes('api.mailchimp.com')) {
    mailchimpCalls.push({ url: u, method: opts.method || 'GET', body: opts.body });
    if (u.endsWith('/ping')) return new Response(JSON.stringify({ health_status: 'ok' }));
    if (u.includes('/segments')) return new Response(JSON.stringify({ segments: [{ id: 77, name: 'quotidien' }] }));
    if (u.endsWith('/campaigns') && opts.method === 'POST') return new Response(JSON.stringify({ id: 'camp1', web_id: 1 }));
    if (u.includes('/campaigns/camp1?fields=status')) return new Response(JSON.stringify({ status: 'save' }));
    if (u.endsWith('/file-manager/files')) return new Response(JSON.stringify({ full_size_url: 'https://mcusercontent.com/test/affiche.png' }));
    return new Response('{}');
  }
  return realFetch(url, opts);
};

let cookie = '';
async function call(fn, method, path, body, headers = {}) {
  const req = new Request(`https://lilmod.fr${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie, 'x-lilmod-admin': '1', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await fn(req);
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const type = res.headers.get('content-type') || '';
  return { status: res.status, data: type.includes('json') ? await res.json() : await res.text(), headers: res.headers };
}
const A = (m, p, b, h) => call(admin, m, `/api/admin${p}`, b, h);
const P = (p) => call(api, 'GET', `/api/v1${p}`);

const week = weekOf(new Date());
const nextWeek = addDaysToKey(week.start, 7);

test('accès administration protégé', async () => {
  assert.equal((await A('GET', '/dashboard')).status, 401);
  assert.equal((await A('POST', '/login', { username: 'admin', password: 'faux' })).status, 401);
  const ok = await A('POST', '/login', { username: 'admin', password: process.env.ADMIN_PASSWORD });
  assert.equal(ok.status, 200);
  assert.match(cookie, /^lilmod_admin=/);
  assert.equal((await A('POST', '/courses', { title: 'x' }, { 'x-lilmod-admin': '' })).status, 403, 'anti-CSRF');
});

let ruleId;
test('récurrence + préparer la semaine suivante + modification isolée', async () => {
  const r = await A('POST', '/rules', {
    title: 'La Paracha de la semaine', teacherId: 'ben-ichay', weekdays: [0, 3], time: '20:30', durationMin: 60,
    timezone: 'Asia/Jerusalem', intervalWeeks: 1, startDate: week.start, joinUrl: 'https://zoom.us/j/123', joinPublic: true,
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  ruleId = r.data.item.id;
  const prep = await A('POST', '/programme/prepare', { weekStart: nextWeek });
  assert.equal(prep.data.created.length, 2);
  const again = await A('POST', '/programme/prepare', { weekStart: nextWeek });
  assert.equal(again.data.created.length, 0, 'pas de doublon');
  const [first, second] = prep.data.created;
  const edit = await A('PUT', `/courses/${first.id}`, { ...first, title: 'Titre spécial', status: 'scheduled' });
  assert.equal(edit.data.course.title, 'Titre spécial');
  const list = await A('GET', `/courses?weekStart=${nextWeek}`);
  assert.equal(list.data.courses.find((c) => c.id === second.id).title, 'La Paracha de la semaine');
});

test('validation : saisie invalide refusée', async () => {
  const bad = await A('POST', '/courses', { title: 'x', start: 'pas une date', joinUrl: 'javascript:alert(1)' });
  assert.equal(bad.status, 400);
});

let privateId;
test('publication, API publique, liens privés protégés', async () => {
  const priv = await A('POST', '/courses', {
    title: 'Cours réservé', teacherId: 'akerman', start: new Date(Date.parse(week.fromUtc) + 3 * 86400000 + 18 * 3600000).toISOString(),
    joinUrl: 'https://zoom.us/j/999?pwd=secret', joinPublic: false, status: 'scheduled', notes: 'note interne',
  });
  privateId = priv.data.course.id;
  // avant publication : invisible
  let pub = await P(`/programme?from=${week.start}&to=${addDaysToKey(nextWeek, 6)}`);
  assert.equal(pub.data.courses.length, 0);
  const v = await A('GET', `/programme/validate?weekStart=${nextWeek}`);
  assert.ok(Array.isArray(v.data.issues));
  await A('POST', '/programme/publish', { weekStart: week.start });
  const res = await A('POST', '/programme/publish', { weekStart: nextWeek, includeDrafts: true });
  assert.equal(res.data.published.length, 2);
  pub = await P(`/programme?from=${week.start}&to=${addDaysToKey(nextWeek, 6)}`);
  assert.equal(pub.data.courses.length, 3);
  const p = pub.data.courses.find((c) => c.id === privateId);
  assert.equal(p.joinUrl, undefined, 'lien Zoom privé non exposé');
  assert.equal(p.notes, undefined, 'notes internes non exposées');
  const one = await P(`/programme/${privateId}`);
  assert.equal(one.status, 200);
  const ics = await P(`/ics/${privateId}`);
  assert.match(ics.data, /BEGIN:VCALENDAR/);
  assert.doesNotMatch(ics.data, /pwd=secret/);
  const del = await A('DELETE', `/courses/${privateId}`);
  assert.equal(del.status, 409, 'un cours publié ne se supprime pas');
});

test('communications : aperçu, WhatsApp, verrous Mailchimp', async () => {
  const prev = await A('GET', `/comms/preview?kind=weekly&period=${nextWeek}`);
  assert.equal(prev.status, 200);
  assert.match(prev.data.whatsapp, /PROGRAMME DE LA SEMAINE/);
  assert.match(prev.data.whatsapp, /Titre spécial/);
  assert.match(prev.data.html, /Paracha Vayetzei/);
  assert.doesNotMatch(prev.data.html, /\*\|UNSUB\|\*/, 'balises remplacées dans l’aperçu');
  const wa = await A('POST', '/comms/whatsapp', { kind: 'weekly', period: nextWeek, text: prev.data.whatsapp, courseIds: prev.data.courseIds });
  assert.equal(wa.status, 200);

  // Sans clé Mailchimp : erreur claire, site non bloqué
  const noKey = await A('POST', '/comms/email', { kind: 'weekly', period: nextWeek, action: 'draft' });
  assert.equal(noKey.status, 503);
  assert.equal((await P('/programme')).status, 200);

  process.env.MAILCHIMP_API_KEY = 'testkey-us21';
  await A('PUT', '/settings', { mailchimp: { audienceId: 'aud1', testEmails: ['test@example.com'] } });
  const draft = await A('POST', '/comms/email', { kind: 'weekly', period: nextWeek, action: 'test' });
  assert.equal(draft.status, 200, JSON.stringify(draft.data));
  assert.equal(draft.data.record.status, 'test');
  assert.ok(mailchimpCalls.some((c) => c.url.includes('/actions/test')));
  assert.ok(!mailchimpCalls.some((c) => c.url.includes('/actions/send') || c.url.includes('/actions/schedule')), 'aucun envoi réel');

  // Second test : le brouillon existant est remis à jour (objet + contenu), sans nouvelle campagne
  mailchimpCalls.length = 0;
  const again = await A('POST', '/comms/email', { kind: 'weekly', period: nextWeek, action: 'test' });
  assert.equal(again.status, 200, JSON.stringify(again.data));
  assert.ok(!mailchimpCalls.some((c) => c.url.endsWith('/campaigns') && c.method === 'POST'), 'pas de nouvelle campagne');
  assert.ok(mailchimpCalls.some((c) => c.url.endsWith('/campaigns/camp1/content') && c.method === 'PUT'), 'contenu mis à jour');
  const patch = mailchimpCalls.find((c) => c.url.endsWith('/campaigns/camp1') && c.method === 'PATCH');
  assert.ok(patch && !JSON.parse(patch.body).settings.subject_line.includes('Paracha'), 'objet sans la paracha');

  const locked = await A('POST', '/comms/email', { kind: 'weekly', period: nextWeek, action: 'schedule', confirm: 'ENVOYER', sendAt: new Date(Date.now() + 3600e3).toISOString() });
  assert.equal(locked.status, 403, 'envois réels verrouillés par défaut');
  const noConfirm = await A('PUT', '/settings', { liveSendingEnabled: true });
  assert.equal(noConfirm.status, 400);
  await A('PUT', '/settings', { liveSendingEnabled: true, confirm: 'ACTIVER' });
  const needWord = await A('POST', '/comms/email', { kind: 'weekly', period: nextWeek, action: 'schedule', sendAt: new Date(Date.now() + 3600e3).toISOString() });
  assert.equal(needWord.status, 400, 'confirmation ENVOYER exigée');
  const sched = await A('POST', '/comms/email', { kind: 'weekly', period: nextWeek, action: 'schedule', confirm: 'ENVOYER', sendAt: new Date(Date.now() + 3600e3).toISOString() });
  assert.equal(sched.status, 200, JSON.stringify(sched.data));
  assert.equal(sched.data.record.status, 'scheduled');
  const twice = await A('POST', '/comms/email', { kind: 'weekly', period: nextWeek, action: 'send', confirm: 'ENVOYER' });
  assert.equal(twice.status, 409, 'pas de double envoi');
  await A('PUT', '/settings', { liveSendingEnabled: false });
  delete process.env.MAILCHIMP_API_KEY;
});

test('annulation après envoi : alerte rectificatif', async () => {
  const list = await A('GET', `/courses?weekStart=${nextWeek}`);
  const c = list.data.courses.find((x) => x.title === 'Titre spécial');
  await A('PUT', `/courses/${c.id}`, { ...c, status: 'cancelled' });
  const v = await A('GET', `/programme/validate?weekStart=${nextWeek}`);
  assert.ok(v.data.issues.some((i) => /rectificatif/.test(i.message)));
  const prev = await A('GET', `/comms/preview?kind=weekly&period=${nextWeek}`);
  assert.doesNotMatch(prev.data.whatsapp, /Titre spécial/, 'cours annulé absent des nouveaux messages');
});

test('dupliquer une semaine, corbeille et restauration', async () => {
  const dup = await A('POST', '/programme/duplicate', { fromWeek: nextWeek, toWeek: addDaysToKey(nextWeek, 7) });
  assert.ok(dup.data.created.length >= 1);
  assert.ok(dup.data.created.every((c) => c.status === 'draft'));
  const id = dup.data.created[0].id;
  assert.equal((await A('DELETE', `/courses/${id}`)).status, 200);
  assert.equal((await A('POST', '/courses/restore', { id })).status, 200);
});

test('vidéos : synchronisation, intervenant et série détectés', async () => {
  const sync = await A('POST', '/videos/sync');
  assert.equal(sync.status, 200);
  const cat = await P('/catalog');
  const v = cat.data.videos.find((x) => x.id === 'abc123def45');
  assert.equal(v.teacherId, 'akerman');
  assert.equal(v.seriesId, 'introduction-a-la-tefila');
  assert.ok(cat.data.categories.some((c) => c.id === 'tefila'));
  assert.equal(cat.data.teachers[0].aliases, undefined);
});

test('comptes, sauvegarde, journal', async () => {
  assert.equal((await A('POST', '/users', { username: 'editeur', password: 'court' })).status, 400);
  assert.equal((await A('POST', '/users', { username: 'editeur', password: 'un-long-mot-de-passe', role: 'editor' })).status, 200);
  const backup = await A('GET', '/backup');
  assert.equal(backup.data.version, 1);
  assert.ok(backup.data.courses.length > 0);
  assert.equal((await A('POST', '/backup/restore', { data: backup.data })).status, 400, 'confirmation exigée');
  assert.equal((await A('POST', '/backup/restore', { data: backup.data, confirm: 'RESTAURER' })).status, 200);
  const logs = await A('GET', '/logs');
  assert.ok(logs.data.items.length > 5);
  // l'éditeur ne peut pas lever le verrou des envois
  cookie = '';
  await A('POST', '/login', { username: 'editeur', password: 'un-long-mot-de-passe' });
  assert.equal((await A('PUT', '/settings', { liveSendingEnabled: true, confirm: 'ACTIVER' })).status, 403);
  assert.equal((await A('GET', '/users')).status, 403);
});

test('tâche horaire résistante aux pannes', async () => {
  const saved = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('réseau indisponible');
  };
  const report = await runHourly(new Date(Date.now() + 30 * 86400000));
  globalThis.fetch = saved;
  assert.ok(report.videosError);
  assert.ok(report.coursesDone >= 1, 'cours passés marqués terminés');
});

test('import du programme rédigé : aperçu, création, récurrences, sans doublon', async () => {
  const { SAMPLE } = await import('./importer.test.js');
  cookie = '';
  await A('POST', '/login', { username: 'admin', password: process.env.ADMIN_PASSWORD });
  const preview = await A('POST', '/programme/import', { text: SAMPLE });
  assert.equal(preview.status, 200, JSON.stringify(preview.data));
  assert.equal(preview.data.items.length, 9);
  assert.equal(preview.data.applied, false);
  const before = (await A('GET', '/courses')).data.courses.length;
  const applied = await A('POST', '/programme/import', { text: SAMPLE, apply: true, status: 'published', createRules: true });
  const fresh = preview.data.items.filter((i) => !i.duplicate).length;
  assert.ok(fresh >= 8, `${fresh} cours nouveaux`);
  assert.equal(applied.data.created, fresh);
  assert.equal(applied.data.rules, fresh);
  assert.equal((await A('GET', '/courses')).data.courses.length, before + fresh);
  const again = await A('POST', '/programme/import', { text: SAMPLE, apply: true, status: 'published', createRules: true });
  assert.equal(again.data.created, 0, 'pas de doublon au second import');
  assert.ok(again.data.items.every((i) => i.duplicate));
  // « Préparer la semaine » ne recrée pas les cours importés
  const prep = await A('POST', '/programme/prepare', { weekStart: '2026-11-15' });
  assert.equal(prep.data.created.filter((c) => c.title.includes('Amida')).length, 0);
  // la semaine suivante est préparée à partir des récurrences créées
  const next = await A('POST', '/programme/prepare', { weekStart: '2026-11-22' });
  assert.ok(next.data.created.length >= 8);
  assert.ok(next.data.created.some((c) => c.organizer === 'Le HOUG'));
  const pub = await P('/programme?from=2026-11-15&to=2026-11-21');
  const elikan = pub.data.courses.find((c) => c.teacherId === 'elikan');
  assert.equal(elikan.joinUrl, 'https://zoom.us/j/99172021386?pwd=fMOKyc6tTVMD4EYBLe80iL8vAKgrk9.1');
  assert.equal(elikan.organizer, 'Midreshet Yehouda-Manitou');
  assert.equal((await A('POST', '/programme/import', { text: 'rien à voir' })).status, 400);
});

test('photo téléversée et servie', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const up = await A('POST', '/media', { dataUrl: `data:image/png;base64,${png}` });
  assert.equal(up.status, 200);
  const res = await api(new Request(`https://lilmod.fr${up.data.url}`));
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal((await A('POST', '/media', { dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' })).status, 400);

  // La sauvegarde contient les images téléversées qui sont utilisées (ici l'affiche de la newsletter)
  const { data: st0 } = await A('GET', '/settings');
  await A('PUT', '/settings', { weekly: { ...st0.settings.weekly, posters: { '2030-01-06': up.data.url } } });
  const bk = await A('GET', '/backup');
  const mediaId = up.data.url.split('/').pop();
  assert.ok(bk.data.media && bk.data.media[mediaId]?.data, 'image incluse dans la sauvegarde');

  // L'affiche de la newsletter est recopiée chez Mailchimp (e-mail lisible même si le site tombe)
  const week = addDaysToKey(weekOf(new Date()).start, 21);
  const { data: st } = await A('GET', '/settings');
  await A('PUT', '/settings', { weekly: { ...st.settings.weekly, posters: { [week]: up.data.url } }, mailchimp: { ...st.settings.mailchimp, audienceId: 'aud1', testEmails: ['test@example.com'] } });
  process.env.MAILCHIMP_API_KEY = 'testkey-us21';
  mailchimpCalls.length = 0;
  const r = await A('POST', '/comms/email', { kind: 'weekly', period: week, action: 'draft' });
  delete process.env.MAILCHIMP_API_KEY;
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(mailchimpCalls.some((c) => c.url.endsWith('/file-manager/files')), 'affiche téléversée chez Mailchimp');
  const content = mailchimpCalls.find((c) => c.url.endsWith('/content') && c.method === 'PUT');
  assert.match(content.body, /mcusercontent\.com\/test\/affiche\.png/);
  assert.doesNotMatch(content.body, /\/api\/v1\/media\//);
});

test('envoi du mercredi : titres YouTube, messages WhatsApp, brouillon Mailchimp', async () => {
  cookie = '';
  await A('POST', '/login', { username: 'admin', password: process.env.ADMIN_PASSWORD });
  const g = await A('GET', '/chabbat?date=2026-12-02');
  assert.equal(g.status, 200, JSON.stringify(g.data));
  assert.equal(g.data.sendAt, '2026-12-02T17:00:00.000Z', 'mercredi 19h00 Israël');
  const v = await A('POST', '/chabbat/video', { url: 'https://youtu.be/ACwFqyC3NUY?si=abc' });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  assert.equal(v.data.url, 'https://www.youtube.com/watch?v=ACwFqyC3NUY');
  assert.equal(v.data.teacher, 'Rav Eytan Fiszon');
  assert.equal(v.data.text, '« Yaakov et Israël »');
  assert.equal((await A('POST', '/chabbat/video', { url: 'https://exemple.com' })).status, 400);
  const form = { paracha: "Vayichla'h", videos: [{ url: v.data.url, teacher: v.data.teacher, text: v.data.text }], print: { url: 'https://bit.ly/4kzHLkX', author: 'Haim Rotenberg', title: 'De Yaakov à Israël' } };
  const saved = await A('PUT', '/chabbat', { date: '2026-12-02', form });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const wa = saved.data.messages.ecouter;
  assert.match(wa, /1️⃣ \*Rav Eytan Fiszon\* – « Yaakov et Israël »/);
  assert.match(wa, /🎥 https:\/\/www\.youtube\.com\/watch\?v=ACwFqyC3NUY\n/);
  assert.doesNotMatch(wa + saved.data.messages.imprimer, /\]\(|\(https?:|\[https?:/, 'aucun lien doublé');
  assert.match(saved.data.messages.imprimer, /👉 https:\/\/bit\.ly\/4kzHLkX/);
  assert.match(saved.data.email.rawHtml, /A écouter !/);
  // la semaine suivante reprend les réglages permanents
  const next = await A('GET', '/chabbat?date=2026-12-09');
  assert.equal(next.data.form.videos.length, 0);
  assert.equal(next.data.form.print.author, 'Haim Rotenberg');

  process.env.MAILCHIMP_API_KEY = 'testkey-us21';
  mailchimpCalls.length = 0;
  const t = await A('POST', '/chabbat/email', { date: '2026-12-02', form, action: 'test' });
  delete process.env.MAILCHIMP_API_KEY;
  assert.equal(t.status, 200, JSON.stringify(t.data));
  assert.equal(t.data.record.status, 'test');
  assert.ok(mailchimpCalls.some((c) => c.url.includes('/actions/test')));
  assert.ok(!mailchimpCalls.some((c) => c.url.includes('/actions/schedule') || c.url.includes('/actions/send')), 'aucun envoi réel');
});
