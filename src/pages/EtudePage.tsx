/**
 * « Un petit mot sur la paracha » : l'étude de la semaine, à lire, imprimer ou enregistrer en PDF.
 * Mise en page du modèle LILMOD (בס"ד, logo, PARACHAT …, titre, pied de page LILMOD-FLASH, signature).
 * Le texte est une structure (paragraphes, gras, italique, notes) réaffichée ici : aucun HTML importé.
 */
import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, Printer } from 'lucide-react';

type Run = { t: string; b?: boolean; i?: boolean; u?: boolean; sup?: boolean; fn?: number };
type Paragraph = { dir: 'ltr' | 'rtl'; align?: 'center'; runs: Run[] };
type Etude = { slug: string; paracha: string; title: string; author: string; flashUrl: string; paragraphs: Paragraph[]; notes: { n: number; paragraphs: Paragraph[] }[] };

const HEBREW_FONT = '"Frank Ruhl Libre", "David Libre", "Times New Roman", serif';

function Runs({ runs, inNote }: { runs: Run[]; inNote?: boolean }) {
  return (
    <>
      {runs.map((r, k) => {
        if (r.fn)
          return (
            <sup key={k} className="text-[0.7em]">
              <a href={`#note-${r.fn}`} id={inNote ? undefined : `ref-${r.fn}`} className="text-inherit no-underline">
                {r.fn}
              </a>
            </sup>
          );
        let node: React.ReactNode = r.t;
        if (r.sup) node = <sup>{node}</sup>;
        if (r.u) node = <u>{node}</u>;
        if (r.i) node = <em>{node}</em>;
        if (r.b) node = <strong>{node}</strong>;
        return <Fragment key={k}>{node}</Fragment>;
      })}
    </>
  );
}

function Para({ p, inNote }: { p: Paragraph; inNote?: boolean }) {
  const rtl = p.dir === 'rtl';
  if (!p.runs.some((r) => r.fn || r.t.trim())) return <p className="h-3" aria-hidden="true" />;
  return (
    <p
      dir={p.dir}
      className={`whitespace-pre-wrap ${inNote ? 'mb-1' : 'mb-3'} ${p.align === 'center' ? 'text-center' : rtl ? 'text-right' : 'text-left'}`}
      style={rtl ? { fontFamily: HEBREW_FONT, fontSize: inNote ? '1em' : '1.12em', lineHeight: 1.6 } : undefined}
    >
      <Runs runs={p.runs} inNote={inNote} />
    </p>
  );
}

export default function EtudePage() {
  const { slug = '' } = useParams();
  const [etude, setEtude] = useState<Etude | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');

  useEffect(() => {
    let live = true;
    fetch(`/api/v1/etude/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (!live) return;
        if (res.status === 404) return setState('missing');
        if (!res.ok) return setState('error');
        const { etude } = await res.json();
        setEtude(etude);
        setState('ok');
      })
      .catch(() => live && setState('error'));
    return () => {
      live = false;
    };
  }, [slug]);

  useEffect(() => {
    // Nom proposé pour le fichier PDF : « Vayigach – Haim Rotenberg ».
    if (etude) document.title = `${etude.paracha}${etude.author ? ` – ${etude.author}` : ''}`;
  }, [etude]);

  if (state !== 'ok' || !etude)
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F1EA] p-6 text-center text-neutral-700">
        {state === 'loading' ? (
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary-200 border-t-primary-700" role="status" aria-label="Chargement" />
        ) : (
          <div>
            <h1 className="font-display text-2xl text-primary-900">{state === 'missing' ? 'Étude introuvable' : 'Étude momentanément indisponible'}</h1>
            <Link to="/" className="mt-4 inline-block font-semibold text-primary-700 underline">
              Retour à l’accueil
            </Link>
          </div>
        )}
      </main>
    );

  const print = () => window.print();

  return (
    <main className="min-h-screen bg-[#F4F1EA] py-6 print:min-h-0 print:bg-white print:py-0 sm:py-10">
      <div className="mx-auto mb-5 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <Link to="/" className="text-sm font-semibold text-primary-800 hover:underline">
          ← lilmod.fr
        </Link>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={print} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary-800 px-4 font-semibold text-white hover:bg-primary-700">
            <Printer className="h-4 w-4" aria-hidden="true" /> Imprimer
          </button>
          <button type="button" onClick={print} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 font-semibold text-primary-900 hover:border-primary-300">
            <Download className="h-4 w-4" aria-hidden="true" /> Télécharger en PDF
          </button>
        </div>
        <p className="w-full text-xs text-neutral-500">Pour le PDF : dans la fenêtre d’impression, choisissez « Enregistrer au format PDF » comme imprimante.</p>
      </div>

      <article
        className="etude-sheet mx-auto max-w-[210mm] bg-white px-5 py-8 text-[15px] leading-[1.55] text-neutral-900 shadow-[0_10px_40px_-20px_rgba(15,30,54,0.35)] print:max-w-none print:p-0 print:text-[11pt] print:shadow-none sm:px-[18mm] sm:py-[16mm]"
        style={{ fontFamily: 'Calibri, Carlito, "Segoe UI", Inter, system-ui, sans-serif' }}
      >
        <header className="mb-8">
          <div className="flex items-start justify-between">
            <img src="/images/lilmod-wordmark.png" alt="LILMOD" width={160} height={40} className="h-9 w-auto rounded-md sm:h-10" />
            <span dir="rtl" className="text-sm font-bold" style={{ fontFamily: HEBREW_FONT }}>
              בס"ד
            </span>
          </div>
          <p className="mt-6 text-center text-lg font-bold uppercase italic tracking-wide text-neutral-900">Parachat {etude.paracha}</p>
          <h1 className="mt-3 text-center text-base font-bold italic leading-snug text-neutral-900 sm:text-lg">{etude.title}</h1>
        </header>

        <div className="text-justify-none">
          {etude.paragraphs.map((p, k) => (
            <Para key={k} p={p} />
          ))}
        </div>

        {etude.notes.length > 0 && (
          <section className="mt-8 border-t border-neutral-300 pt-3 text-[0.82em] leading-snug text-neutral-700" aria-label="Notes">
            {etude.notes.map((note) => (
              <div key={note.n} id={`note-${note.n}`} className="mb-2 flex gap-2">
                <a href={`#ref-${note.n}`} className="shrink-0 font-semibold text-neutral-800 no-underline">
                  {note.n}.
                </a>
                <div className="min-w-0 flex-1">
                  {note.paragraphs.map((p, k) => (
                    <Para key={k} p={p} inNote />
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}

        <footer className="mt-10 break-inside-avoid">
          {etude.flashUrl && (
            <p className="italic">
              Pour recevoir l’article Paracha chaque semaine intégrez le groupe{' '}
              <a href={etude.flashUrl} className="text-blue-700 underline" target="_blank" rel="noopener noreferrer">
                LILMOD-FLASH
              </a>
            </p>
          )}
          <img src="/images/lilmod-fr-torah-mitzion.webp" alt="Lilmod-Fr · Torah MiTzion" width={566} height={329} className="mt-6 h-24 w-auto" />
          {etude.author && <p className="mt-4 text-right font-bold uppercase italic">Par {etude.author}</p>}
        </footer>
      </article>
    </main>
  );
}
