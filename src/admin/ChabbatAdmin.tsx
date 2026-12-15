/**
 * Administration — « Votre RDV spécial Chabat » (envoi du mercredi, 19h00 heure d'Israël).
 * On colle les liens : les titres YouTube sont lus automatiquement, les deux messages WhatsApp
 * (« A écouter ! », « A imprimer ! ») et l'e-mail se mettent à jour en direct.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Copy, Loader2, Mail, MessageCircle, Plus, Save, Search, Send, Trash2 } from 'lucide-react';
import { adminApi, useAdmin } from './api';
import { Field, Panel, Pill, btn, useFlash } from './ui';
import InstagramPanel, { type Insta } from './InstagramPanel';
import EtudeUpload from './EtudeUpload';
import type { Session } from './AdminApp';
import { addDaysToKey, formatDayKey } from '../../shared/time.js';
import { CHABBAT_DEFAULTS, emailChabbat, nextWednesdayKey, whatsappEcouter, whatsappImprimer } from '../../shared/chabbat.js';
import { previewMergeTags, whatsappShareUrl } from '../../shared/messages.js';

type Video = { url: string; teacher: string; text: string; loading?: boolean; error?: string };
type Suggestion = { url: string; title: string; channel: string; published: string; teacher: string; teacherId: string; text: string; suggested: boolean };
type Form = {
  paracha: string;
  videos: Video[];
  print: { url: string; author: string; title: string };
  announcement: string;
  sefer: boolean;
  seferUrl: string;
  flashUrl: string;
  subject: string;
  insta: Insta;
};

const STATUS_LABEL: Record<string, string> = { prepared: 'préparé', draft: 'brouillon Mailchimp', test: 'test envoyé', scheduled: 'programmé', sent: 'envoyé', failed: 'échec' };
const emptyVideo = (): Video => ({ url: '', teacher: '', text: '' });

export default function ChabbatAdmin({ session }: { session: Session }) {
  const [params, setParams] = useSearchParams();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date')! : nextWednesdayKey();
  const { data, loading, error, reload } = useAdmin<any>(`/chabbat?date=${date}`);
  const { data: settings } = useAdmin<any>('/settings');
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState('');
  const [copied, setCopied] = useState('');
  const [confirmWord, setConfirmWord] = useState('');
  const flash = useFlash();
  const dirty = useRef(false);

  useEffect(() => {
    if (data?.form) {
      const f = data.form as Form;
      setForm({ ...f, insta: { ...CHABBAT_DEFAULTS.insta, ...(f.insta || {}) }, videos: f.videos.length ? f.videos : [emptyVideo(), emptyVideo(), emptyVideo(), emptyVideo()] });
      dirty.current = false;
    }
  }, [data]);

  const clean = (f: Form) => ({ ...f, videos: f.videos.filter((v) => v.url || v.text || v.teacher).map(({ url, teacher, text }) => ({ url, teacher, text })) });
  const ecouter = useMemo(() => (form ? whatsappEcouter(clean(form)) : ''), [form]);
  const imprimer = useMemo(() => (form ? whatsappImprimer(clean(form)) : ''), [form]);
  const emailHtml = useMemo(() => (form ? previewMergeTags(emailChabbat(clean(form)).html) : ''), [form]);

  const update = (fn: (f: Form) => Form) => {
    dirty.current = true;
    setForm((f) => (f ? fn(f) : f));
  };
  const setVideo = (i: number, patch: Partial<Video>) => update((f) => ({ ...f, videos: f.videos.map((v, k) => (k === i ? { ...v, ...patch } : v)) }));

  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [searching, setSearching] = useState(false);
  const search = async () => {
    if (!form?.paracha) return flash.error('Indiquez d’abord la paracha.');
    setSearching(true);
    try {
      const r = await adminApi('POST', '/chabbat/suggestions', { paracha: form.paracha });
      setSuggestions(r.results);
      if (!r.results.length) flash.error('Aucun cours trouvé sur les chaînes LILMOD et Midreshet pour cette paracha.');
    } catch (e: any) {
      flash.error(e.message);
    } finally {
      setSearching(false);
    }
  };
  /** Ajoute un cours proposé : remplit la première ligne vide, sinon en ajoute une. */
  const addSuggestion = (sg: Suggestion) =>
    update((f) => {
      const videos = [...f.videos];
      const empty = videos.findIndex((v) => !v.url && !v.text && !v.teacher);
      const item = { url: sg.url, teacher: sg.teacher, text: sg.text };
      if (empty >= 0) videos[empty] = item;
      else videos.push(item);
      return { ...f, videos };
    });
  /** Remplit les lignes avec un cours par enseignant (les ★ proposés). */
  const useSuggested = () =>
    update((f) => ({ ...f, videos: (suggestions || []).filter((x) => x.suggested).slice(0, 4).map((sg) => ({ url: sg.url, teacher: sg.teacher, text: sg.text })) }));

  const readTitle = async (i: number, url: string) => {
    if (!/youtu/.test(url)) return;
    setVideo(i, { loading: true, error: '' });
    try {
      const r = await adminApi('POST', '/chabbat/video', { url });
      setVideo(i, { url: r.url, teacher: r.teacher, text: r.text, loading: false });
    } catch (e: any) {
      setVideo(i, { loading: false, error: e.message });
    }
  };

  const shift = (n: number) => {
    const next = new URLSearchParams(params);
    next.set('date', addDaysToKey(date, n * 7));
    setParams(next, { replace: true });
  };

  const save = async (silent = false, next: Form | null = form) => {
    if (!next) return;
    setBusy('save');
    try {
      await adminApi('PUT', '/chabbat', { date, form: clean(next) });
      dirty.current = false;
      if (!silent) flash.ok('Enregistré.');
    } catch (e: any) {
      flash.error(e.message);
    } finally {
      setBusy('');
    }
  };

  const email = async (action: 'draft' | 'test' | 'schedule') => {
    if (!form) return;
    setBusy(action);
    try {
      const r = await adminApi('POST', '/chabbat/email', { date, form: clean(form), action, confirm: confirmWord });
      dirty.current = false;
      flash.ok(`E-mail : ${STATUS_LABEL[r.record.status] || r.record.status}.`);
      setConfirmWord('');
      reload();
    } catch (e: any) {
      flash.error(e.message);
    } finally {
      setBusy('');
    }
  };

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(''), 2000);
      if (dirty.current) save(true);
    } catch {
      flash.error('Copie impossible : sélectionnez le texte et copiez-le manuellement.');
    }
  };

  const record = data?.record;
  const final = record && ['scheduled', 'sent'].includes(record.status);
  const sendLabel = data?.sendAt ? new Date(data.sendAt).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' }) : '';

  const message = (title: string, text: string, key: string) => (
    <Panel title={title}>
      <label className="sr-only" htmlFor={`wa-${key}`}>{title}</label>
      <textarea id={`wa-${key}`} readOnly className="field min-h-[260px] font-mono text-[13px] leading-6" value={text} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btn.primary} onClick={() => copy(text, key)}>
          {copied === key ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} Copier le message
        </button>
        <a href={whatsappShareUrl(text)} target="_blank" rel="noopener noreferrer" className={btn.green}>
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Ouvrir dans WhatsApp
        </a>
      </div>
    </Panel>
  );

  return (
    <div className="space-y-5">
      {flash.node}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-neutral-950">RDV spécial Chabat</h1>
          <p className="text-sm text-neutral-500">Collez les liens : les titres YouTube sont lus automatiquement, les messages et l'e-mail se remplissent tout seuls.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={btn.outline} onClick={() => shift(-1)} aria-label="Semaine précédente">‹</button>
          <span className="text-sm font-semibold">Mercredi {formatDayKey(date).split(' ').slice(1).join(' ')}</span>
          <button type="button" className={btn.outline} onClick={() => shift(1)} aria-label="Semaine suivante">›</button>
        </div>
      </div>

      {loading && <p className="text-neutral-500">Chargement…</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}

      {form && (
        <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
          <div className="space-y-5">
            <Panel title="A écouter ! — les cours sur la Paracha">
              <Field label="Paracha de la semaine" htmlFor="ch-paracha" hint="Remplie automatiquement, modifiable">
                <input id="ch-paracha" className="field" value={form.paracha} onChange={(e) => update((f) => ({ ...f, paracha: e.target.value }))} />
              </Field>
              <div className="mt-3 rounded-xl border border-accent-200 bg-accent-50/50 p-3">
                <button type="button" className={btn.accent} disabled={searching} onClick={search}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />} Chercher les cours de la paracha
                </button>
                <p className="mt-2 text-xs text-neutral-600">Sur les chaînes LILMOD, Midreshet Yehouda et Midreshet Yehouda-Manitou uniquement. ★ = un cours proposé par enseignant (le plus récent).</p>
                {suggestions && suggestions.length > 0 && (
                  <>
                    <button type="button" className={`${btn.outline} mt-3`} onClick={useSuggested}>
                      Prendre les ★ (un cours par enseignant)
                    </button>
                    <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
                      {suggestions.map((sg) => {
                        const used = form.videos.some((v) => v.url === sg.url);
                        const sameTeacher = !used && form.videos.some((v) => v.teacher && v.teacher === sg.teacher);
                        return (
                          <li key={sg.url} className="flex items-start gap-2 rounded-lg bg-white p-2 text-sm">
                            <span className="w-4 flex-shrink-0 text-accent-600">{sg.suggested ? '★' : ''}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold text-neutral-900">{sg.teacher || 'Intervenant ?'} – {sg.text}</span>
                              <span className="block truncate text-xs text-neutral-500">{sg.channel} · {sg.published} · <a href={sg.url} target="_blank" rel="noopener noreferrer" className="underline">voir</a></span>
                              {sameTeacher && <span className="block text-xs text-amber-700">Cet enseignant est déjà dans la liste.</span>}
                            </span>
                            <button type="button" className={btn.outline} disabled={used} onClick={() => addSuggestion(sg)}>
                              {used ? 'Ajouté' : 'Ajouter'}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
              <ol className="mt-4 space-y-4">
                {form.videos.map((v, i) => (
                  <li key={i} className="rounded-xl border border-neutral-200 p-3">
                    <div className="flex items-center gap-2">
                      <span className="w-6 text-center font-semibold text-accent-700">{i + 1}</span>
                      <label className="sr-only" htmlFor={`ch-url-${i}`}>Lien YouTube du cours {i + 1}</label>
                      <input
                        id={`ch-url-${i}`}
                        className="field min-w-0 flex-1"
                        placeholder="Lien YouTube (https://www.youtube.com/watch?v=…)"
                        value={v.url}
                        onChange={(e) => setVideo(i, { url: e.target.value })}
                        onBlur={(e) => e.target.value && !v.text && readTitle(i, e.target.value)}
                        onPaste={(e) => {
                          const url = e.clipboardData.getData('text').trim();
                          if (url) setTimeout(() => readTitle(i, url), 0);
                        }}
                      />
                      {v.loading && <Loader2 className="h-4 w-4 animate-spin text-neutral-400" aria-label="Lecture du titre" />}
                      <button type="button" className="rounded-lg p-2 text-neutral-400 hover:bg-red-50 hover:text-red-600" aria-label={`Retirer le cours ${i + 1}`} onClick={() => update((f) => ({ ...f, videos: f.videos.filter((_, k) => k !== i) }))}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    {v.error && <p className="mt-1 text-xs text-red-600">{v.error}</p>}
                    <div className="mt-2 grid gap-2">
                      <input className="field" aria-label={`Intervenant du cours ${i + 1} (en gras)`} placeholder="Rav … (en gras)" value={v.teacher} onChange={(e) => setVideo(i, { teacher: e.target.value })} />
                      <textarea rows={2} className="field" aria-label={`Titre du cours ${i + 1}`} placeholder="« Titre du cours »" value={v.text} onChange={(e) => setVideo(i, { text: e.target.value })} />
                    </div>
                  </li>
                ))}
              </ol>
              {form.videos.length < 10 && (
                <button type="button" className={`${btn.outline} mt-3`} onClick={() => update((f) => ({ ...f, videos: [...f.videos, emptyVideo()] }))}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter un cours
                </button>
              )}
            </Panel>

            <Panel title="A imprimer !">
              <div className="grid gap-3">
                <EtudeUpload
                  paracha={form.paracha}
                  title={form.print.title}
                  author={form.print.author}
                  flashUrl={form.flashUrl}
                  url={form.print.url}
                  flash={flash}
                  onPublished={({ url, paracha }) => {
                    const next = { ...form, paracha: form.paracha || paracha, print: { ...form.print, url } };
                    setForm(next);
                    save(true, next);
                  }}
                />
                <Field label="Lien de l'étude (bit.ly, Google Docs…)" htmlFor="ch-print-url"><input id="ch-print-url" className="field" value={form.print.url} onChange={(e) => update((f) => ({ ...f, print: { ...f.print, url: e.target.value } }))} /></Field>
                <Field label="Auteur" htmlFor="ch-print-author"><input id="ch-print-author" className="field" value={form.print.author} onChange={(e) => update((f) => ({ ...f, print: { ...f.print, author: e.target.value } }))} /></Field>
                <Field label="Titre de l'étude" htmlFor="ch-print-title"><input id="ch-print-title" className="field" value={form.print.title} onChange={(e) => update((f) => ({ ...f, print: { ...f.print, title: e.target.value } }))} /></Field>
              </div>
            </Panel>

            <Panel title="Visuels Instagram">
              <InstagramPanel
                date={date}
                paracha={form.paracha}
                author={form.print.author || 'Haim Rotenberg'}
                insta={form.insta}
                courses={clean(form).videos.map((v) => ({ teacher: v.teacher, text: v.text }))}
                onChange={(patch) => update((f) => ({ ...f, insta: { ...f.insta, ...patch } }))}
              />
              <button type="button" className={`${btn.outline} mt-4`} disabled={!!busy} onClick={() => save()}>
                <Save className="h-4 w-4" aria-hidden="true" /> Enregistrer
              </button>
            </Panel>

            <Panel title="E-mail : compléments">
              <Field label="Annonce de la semaine (facultatif, e-mail seulement)" htmlFor="ch-annonce" hint="Ex. un événement partenaire. Les liens deviennent cliquables, *gras* et _italique_ sont pris en compte.">
                <textarea id="ch-annonce" rows={5} className="field" value={form.announcement} onChange={(e) => update((f) => ({ ...f, announcement: e.target.value }))} />
              </Field>
              <label className="mt-3 flex items-center gap-2 text-sm text-neutral-700">
                <input type="checkbox" checked={form.sefer} onChange={(e) => update((f) => ({ ...f, sefer: e.target.checked }))} /> Bloc « Rejoindre la communauté SEFER »
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Objet de l'e-mail" htmlFor="ch-subject"><input id="ch-subject" className="field" value={form.subject} onChange={(e) => update((f) => ({ ...f, subject: e.target.value }))} /></Field>
                <Field label="Lien du groupe LILMOD Flash" htmlFor="ch-flash"><input id="ch-flash" className="field" value={form.flashUrl} onChange={(e) => update((f) => ({ ...f, flashUrl: e.target.value }))} /></Field>
              </div>
              <button type="button" className={`${btn.outline} mt-4`} disabled={!!busy} onClick={() => save()}>
                <Save className="h-4 w-4" aria-hidden="true" /> Enregistrer
              </button>
            </Panel>
          </div>

          <div className="space-y-5">
            {message('Message WhatsApp « A écouter ! »', ecouter, 'ecouter')}
            {message('Message WhatsApp « A imprimer ! »', imprimer, 'imprimer')}

            <Panel title={<span>E-mail · <span className="font-sans text-sm font-normal text-neutral-600">{form.subject}</span></span>}>
              <iframe title="Aperçu de l'e-mail" srcDoc={emailHtml} className="h-[560px] w-full rounded-xl border border-neutral-200 bg-white" sandbox="" />
              <div className="mt-4 space-y-3 text-sm">
                <p className="text-neutral-600">Envoi habituel : <strong>{sendLabel} (heure d'Israël)</strong>.</p>
                {record && (
                  <p className="flex flex-wrap items-center gap-2">
                    <Pill className="bg-neutral-100 text-neutral-700">{STATUS_LABEL[record.status] || record.status}</Pill>
                    {record.lastError && <span className="text-red-600">{record.lastError}</span>}
                  </p>
                )}
                {final ? (
                  <p className="text-neutral-700">Cet e-mail est déjà programmé ou envoyé : modifiez-le directement dans Mailchimp.</p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={btn.outline} disabled={!!busy} onClick={() => email('draft')}>
                        <Mail className="h-4 w-4" aria-hidden="true" /> {record?.campaignId ? 'Mettre à jour le brouillon Mailchimp' : 'Créer le brouillon Mailchimp'}
                      </button>
                      <button type="button" className={btn.primary} disabled={!!busy} onClick={() => email('test')}>
                        <Send className="h-4 w-4" aria-hidden="true" /> Envoyer un test
                      </button>
                    </div>
                    <p className="text-xs text-neutral-500">Le test part uniquement vers les adresses de test : {(settings?.settings?.mailchimp?.testEmails || []).join(', ') || 'aucune configurée'}.</p>
                    {session.role === 'admin' && settings?.settings?.liveSendingEnabled && (
                      <div className="rounded-xl border border-neutral-200 p-3">
                        <Field label={`Programmer l'envoi aux abonnés (${sendLabel}, heure d'Israël) — tapez ENVOYER`} htmlFor="ch-confirm">
                          <input id="ch-confirm" className="field" value={confirmWord} onChange={(e) => setConfirmWord(e.target.value)} autoComplete="off" />
                        </Field>
                        <button type="button" className={`${btn.accent} mt-2`} disabled={confirmWord !== 'ENVOYER' || !!busy} onClick={() => email('schedule')}>
                          Programmer mercredi 19h00
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
