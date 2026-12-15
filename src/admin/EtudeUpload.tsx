/**
 * Administration — « A imprimer ! » : on téléverse le Word reçu le mercredi, le site le met en page
 * (modèle LILMOD) sur une page à imprimer ou enregistrer en PDF, et remplit le lien, le titre et l'auteur.
 */
import { useRef, useState } from 'react';
import { ExternalLink, FileUp, Loader2 } from 'lucide-react';
import { adminApi } from './api';
import { btn } from './ui';
import { readEtudeDocx, type EtudeContent } from './etudeDocx';

type Props = {
  paracha: string;
  title: string;
  author: string;
  flashUrl: string;
  url: string;
  onPublished: (patch: { url: string; title: string; author: string; paracha: string }) => void;
  flash: { ok: (m: string) => void; error: (m: string) => void };
};

export default function EtudeUpload({ paracha, title, author, flashUrl, url, onPublished, flash }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState<EtudeContent | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');

  const read = async (file?: File) => {
    if (!file) return;
    setBusy('read');
    try {
      setContent(await readEtudeDocx(file));
      setName(file.name);
    } catch (e: any) {
      flash.error(e.message || 'Document illisible.');
      setContent(null);
    } finally {
      setBusy('');
      if (input.current) input.current.value = '';
    }
  };

  const publish = async () => {
    if (!content) return;
    const p = paracha || content.paracha;
    if (!p) return flash.error('Indiquez la paracha (en haut de la page).');
    if (!title.trim()) return flash.error('Indiquez d’abord le titre de l’étude.');
    setBusy('publish');
    try {
      const r = await adminApi('PUT', '/etude', { paracha: p, title, author, flashUrl, paragraphs: content.paragraphs, notes: content.notes });
      onPublished({ url: r.url, title, author, paracha: p });
      flash.ok('Étude publiée : le lien « A imprimer ! » est rempli.');
    } catch (e: any) {
      flash.error(e.message);
    } finally {
      setBusy('');
    }
  };

  const isSite = /\/etude\//.test(url);
  return (
    <div className="rounded-xl border border-accent-200 bg-accent-50/50 p-3">
      <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" id="etude-file" onChange={(e) => read(e.target.files?.[0])} />
      <label htmlFor="etude-file" className={`${btn.accent} cursor-pointer`}>
        {busy === 'read' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileUp className="h-4 w-4" aria-hidden="true" />} Téléverser l’étude (Word)
      </label>
      <p className="mt-2 text-xs text-neutral-600">
        Le site met le texte en page (modèle LILMOD), avec les boutons « Imprimer » et « Télécharger en PDF ». Pas de Google Drive ni de bit.ly.
      </p>
      {content && (
        <div className="mt-3 space-y-2 text-sm">
          <p className="text-neutral-700">
            <strong>{name}</strong> : {content.paragraphs.length} paragraphes, {content.notes.length} note{content.notes.length > 1 ? 's' : ''}
            {content.paracha ? ` · paracha détectée : ${content.paracha}` : ''}.
          </p>
          {!title.trim() && <p className="text-amber-700">Remplissez le titre de l’étude ci-dessous avant de publier.</p>}
          <button type="button" className={btn.primary} disabled={!!busy} onClick={publish}>
            {busy === 'publish' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Publier l’étude sur le site
          </button>
        </div>
      )}
      {isSite && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary-700 hover:underline">
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> Voir / imprimer l’étude
        </a>
      )}
    </div>
  );
}
