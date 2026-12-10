/**
 * Administration — visuels Instagram du mercredi (format 4:5, 1080 × 1350), logo LILMOD sur chaque image.
 * 1-3 : carrousel « Un petit mot sur la paracha » (accroche, verset + citation, appel à l'action)
 * 4   : « La paracha en N cours » (les cours du RDV Chabat)
 * 5   : témoignage d'Alya (textes réels du site)
 * Tout est dessiné dans le navigateur : rien n'est publié, on télécharge les images et on copie la légende.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { Field, btn } from './ui';
import { TESTIMONIALS } from '../lib/constants';

export type Insta = { hook: string; subtitle: string; verseHe: string; verseFr: string; quote: string; testimonial: number };
type Course = { teacher: string; text: string };

const W = 1080;
const H = 1350;
const P = 90;
const NAVY = '#0F1E36';
const NAVY_LIGHT = '#23406B';
const CREAM = '#F7F1E3';
const GOLD = '#C4A963';
const GOLD_DARK = '#B8860B';
const ORANGE = '#EFA52F';
const WORDMARK = '/images/lilmod-wordmark.png';

const SERIF = 'Fraunces, Georgia, serif';
const SANS = 'Inter, system-ui, sans-serif';
const HEBREW = '"Frank Ruhl Libre", "David Libre", serif';

let wordmark: Promise<HTMLImageElement | null> | null = null;
const loadWordmark = () =>
  (wordmark ??= new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = WORDMARK;
  }));

let fontsReady: Promise<unknown> | null = null;
const loadFonts = () =>
  (fontsReady ??= Promise.all(
    [`700 100px ${SERIF}`, `italic 500 80px ${SERIF}`, `500 80px ${SERIF}`, `400 36px ${SANS}`, `600 36px ${SANS}`, `700 36px ${SANS}`, `500 56px ${HEBREW}`].map((f) =>
      document.fonts?.load(f).catch(() => null),
    ),
  ));

/** Découpe un texte en lignes qui tiennent dans maxWidth (police déjà réglée sur ctx). */
function lines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/[ \t]+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Écrit un bloc de texte ; réduit la police si besoin pour tenir en maxLines. Renvoie le y sous le bloc. */
function block(
  ctx: CanvasRenderingContext2D,
  text: string,
  o: { x: number; y: number; size: number; font: (size: number) => string; color: string; maxWidth?: number; maxLines?: number; lh?: number; align?: CanvasTextAlign; minSize?: number },
) {
  if (!text.trim()) return o.y;
  const maxWidth = o.maxWidth ?? W - 2 * P;
  let size = o.size;
  let ls: string[];
  for (;;) {
    ctx.font = o.font(size);
    ls = lines(ctx, text, maxWidth);
    if (!o.maxLines || ls.length <= o.maxLines || size <= (o.minSize ?? size * 0.6)) break;
    size -= 4;
  }
  if (o.maxLines && ls.length > o.maxLines) {
    ls = ls.slice(0, o.maxLines);
    ls[ls.length - 1] = ls[ls.length - 1].replace(/[\s,;:.]*\S*$/, '') + '…';
  }
  const lh = size * (o.lh ?? 1.15);
  ctx.fillStyle = o.color;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  let y = o.y + size;
  for (const l of ls) {
    ctx.fillText(l, o.x, y);
    y += lh;
  }
  ctx.textAlign = 'left';
  return y - lh + size * 0.35;
}

function background(ctx: CanvasRenderingContext2D, dark: boolean) {
  if (dark) {
    const g = ctx.createRadialGradient(W * 0.8, 0, 50, W * 0.8, 0, H * 1.1);
    g.addColorStop(0, NAVY_LIGHT);
    g.addColorStop(0.6, NAVY);
    g.addColorStop(1, NAVY);
    ctx.fillStyle = g;
  } else ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, W, H);
}

function kicker(ctx: CanvasRenderingContext2D, text: string, color: string) {
  ctx.font = `600 30px ${SANS}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '6px';
  ctx.fillText(text.toUpperCase(), P, 130);
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';
}

function bar(ctx: CanvasRenderingContext2D, y: number) {
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.roundRect(P, y, 120, 8, 4);
  ctx.fill();
  return y + 8;
}

function drawWordmark(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, h: number) {
  if (!img) return;
  const w = (img.width / img.height) * h;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.25)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h * 0.14);
  ctx.fillStyle = ORANGE;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  ctx.drawImage(img, x, y, w, h);
  ctx.restore();
}

/** Logo en haut à droite, sur chaque visuel. */
const corner = (ctx: CanvasRenderingContext2D, img: HTMLImageElement | null) => img && drawWordmark(ctx, img, W - P - (img.width / img.height) * 72, 80, 72);

function footer(ctx: CanvasRenderingContext2D, left: string, color: string, right?: { text?: string; dots?: [number, number]; color?: string }) {
  ctx.font = `600 30px ${SANS}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(left, P, H - 80);
  if (right?.text) {
    ctx.textAlign = 'right';
    ctx.fillStyle = right.color ?? color;
    ctx.fillText(right.text, W - P, H - 80);
    ctx.textAlign = 'left';
  }
  if (right?.dots) {
    const [n, on] = right.dots;
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.arc(W - P - 7 - (n - 1 - i) * 26, H - 90, 7, 0, Math.PI * 2);
      ctx.fillStyle = i === on ? (right.color ?? ORANGE) : color === '#FFFFFF' ? 'rgba(255,255,255,.3)' : 'rgba(15,30,54,.2)';
      ctx.fill();
    }
  }
}

const guillemets = (s: string) => {
  const t = s.trim().replace(/^[«"“\s]+|[»"”\s]+$/g, '');
  return t ? `«\u00a0${t}\u00a0»` : '';
};

type Visual = { key: string; label: string; draw: (ctx: CanvasRenderingContext2D, img: HTMLImageElement | null) => void };

function buildVisuals({ paracha, author, insta, courses }: { paracha: string; author: string; insta: Insta; courses: Course[] }): Visual[] {
  const p = paracha || 'de la semaine';
  const testimonial = TESTIMONIALS[insta.testimonial] ?? TESTIMONIALS[0];
  const total = 3;
  return [
    {
      key: 'carrousel-1',
      label: 'Carrousel · 1 accroche',
      draw: (ctx, img) => {
        background(ctx, true);
        corner(ctx, img);
        kicker(ctx, `Parachat ${p}`, GOLD);
        let y = block(ctx, insta.hook || `Parachat ${p}`, { x: P, y: 180, size: 104, minSize: 70, maxLines: 5, lh: 1.05, font: (s) => `700 ${s}px ${SERIF}`, color: '#FFFFFF' });
        y = bar(ctx, y + 40);
        block(ctx, insta.subtitle, { x: P, y: y + 40, size: 40, maxLines: 4, lh: 1.4, maxWidth: 820, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(255,255,255,.85)' });
        footer(ctx, `Un petit mot sur la paracha · ${author}`, '#FFFFFF', { text: 'Glissez →', color: GOLD });
      },
    },
    {
      key: 'carrousel-2',
      label: 'Carrousel · 2 verset et citation',
      draw: (ctx, img) => {
        background(ctx, false);
        corner(ctx, img);
        kicker(ctx, `${p} · 2/${total}`, GOLD_DARK);
        let y = 190;
        if (insta.verseHe.trim()) {
          ctx.direction = 'rtl';
          y = block(ctx, insta.verseHe, { x: W - P, y, size: 56, maxLines: 3, lh: 1.3, align: 'right', font: (s) => `500 ${s}px ${HEBREW}`, color: GOLD_DARK });
          ctx.direction = 'ltr';
          y += 10;
        }
        if (insta.verseFr.trim()) y = block(ctx, insta.verseFr, { x: P, y: y + 10, size: 36, maxLines: 4, lh: 1.4, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(15,30,54,.75)' });
        if (insta.verseHe.trim() || insta.verseFr.trim()) y = bar(ctx, y + 40);
        block(ctx, guillemets(insta.quote), { x: P, y: y + 50, size: 84, minSize: 54, maxLines: 6, lh: 1.15, font: (s) => `italic 500 ${s}px ${SERIF}`, color: NAVY });
        footer(ctx, author, NAVY, { dots: [total, 1] });
      },
    },
    {
      key: 'carrousel-3',
      label: 'Carrousel · 3 appel à l’action',
      draw: (ctx, img) => {
        background(ctx, true);
        drawWordmark(ctx, img, P, 300, 120);
        let y = block(ctx, 'L’article complet vous attend.', { x: P, y: 460, size: 84, maxLines: 3, lh: 1.05, font: (s) => `700 ${s}px ${SERIF}`, color: '#FFFFFF' });
        y = bar(ctx, y + 40);
        y = block(ctx, '📩 Recevez-le chaque mercredi :', { x: P, y: y + 50, size: 40, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(255,255,255,.9)' });
        y = block(ctx, 'lien en bio → LILMOD Flash', { x: P, y: y + 6, size: 40, font: (s) => `700 ${s}px ${SANS}`, color: '#FFFFFF' });
        y = block(ctx, '🔖 Enregistrez ce post pour le relire à Chabat', { x: P, y: y + 40, size: 40, maxLines: 2, lh: 1.4, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(255,255,255,.9)' });
        block(ctx, '📤 Envoyez-le à quelqu’un qui étudie la paracha', { x: P, y: y + 14, size: 40, maxLines: 2, lh: 1.4, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(255,255,255,.9)' });
        footer(ctx, 'lilmod.fr', '#FFFFFF', { dots: [total, 2], color: GOLD });
      },
    },
    {
      key: 'cours',
      label: `La paracha en ${courses.length} cours`,
      draw: (ctx, img) => {
        background(ctx, true);
        corner(ctx, img);
        kicker(ctx, 'RDV du mercredi', GOLD);
        let y = block(ctx, `La paracha en ${courses.length} cours.`, { x: P, y: 175, size: 80, minSize: 60, maxLines: 2, lh: 1.05, font: (s) => `700 ${s}px ${SERIF}`, color: '#FFFFFF' });
        y = block(ctx, 'Lequel choisissez-vous ?', { x: P, y: y - 10, size: 80, minSize: 60, maxLines: 2, lh: 1.05, font: (s) => `700 ${s}px ${SERIF}`, color: ORANGE });
        y += 20;
        if (!courses.length) {
          block(ctx, 'Ajoutez les cours dans « A écouter ! » pour remplir ce visuel.', { x: P, y: y + 40, size: 40, maxLines: 3, lh: 1.4, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(255,255,255,.7)' });
          return;
        }
        const room = H - 170 - y;
        const per = Math.min(190, room / Math.max(courses.length, 1));
        courses.forEach((c, i) => {
          const top = y + i * per;
          ctx.font = `700 60px ${SERIF}`;
          ctx.fillStyle = ORANGE;
          ctx.fillText(String(i + 1), P, top + 62);
          const yy = block(ctx, c.teacher, { x: P + 90, y: top + 18, size: 40, maxLines: 1, maxWidth: W - 2 * P - 90, font: (s) => `600 ${s}px ${SANS}`, color: '#FFFFFF' });
          block(ctx, c.text, { x: P + 90, y: yy + 4, size: 32, maxLines: per > 170 ? 2 : 1, lh: 1.25, maxWidth: W - 2 * P - 90, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(255,255,255,.8)' });
          ctx.fillStyle = 'rgba(196,169,99,.35)';
          ctx.fillRect(P, top + per - 4, W - 2 * P, 2);
        });
        const nums = courses.map((_, i) => i + 1);
        const answer = nums.length > 1 ? `${nums.slice(0, -1).join(', ')} ou ${nums[nums.length - 1]}` : '1';
        footer(ctx, `Répondez ${answer} en commentaire 👇`, '#FFFFFF');
      },
    },
    {
      key: 'temoignage',
      label: 'Témoignage d’Alya',
      draw: (ctx, img) => {
        background(ctx, false);
        corner(ctx, img);
        kicker(ctx, 'Ils ont fait leur Alya', GOLD_DARK);
        ctx.font = `700 260px ${SERIF}`;
        ctx.fillStyle = ORANGE;
        ctx.fillText('“', P - 10, 400);
        let y = block(ctx, testimonial.highlight, { x: P, y: 420, size: 88, minSize: 60, maxLines: 4, lh: 1.12, font: (s) => `italic 500 ${s}px ${SERIF}`, color: NAVY });
        y = bar(ctx, y + 40);
        block(ctx, guillemets(testimonial.quote), { x: P, y: y + 40, size: 36, minSize: 34, maxLines: 9, lh: 1.5, maxWidth: 880, font: (s) => `400 ${s}px ${SANS}`, color: 'rgba(15,30,54,.8)' });
        footer(ctx, `${testimonial.name} · ${testimonial.age} ans · ${testimonial.city}`, NAVY);
      },
    },
  ];
}

const hashtag = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '');

function instaCaptions({ paracha, author, insta, courses }: { paracha: string; author: string; insta: Insta; courses: Course[] }) {
  const tag = hashtag(paracha);
  const tags = `#paracha${tag ? ` #${tag}` : ''} #Torah #Israel #Alya #LILMOD`;
  const carrousel = [
    insta.hook,
    insta.subtitle,
    insta.quote ? `${guillemets(insta.quote)}\n— ${author}` : '',
    `📖 Un petit mot sur la Parachat ${paracha}, par ${author}.`,
    '📩 L’article complet chaque mercredi dans LILMOD Flash : lien en bio.\n🔖 Enregistrez pour le relire à Chabat.\n📤 Envoyez-le à quelqu’un qui étudie la paracha.',
    tags,
  ]
    .filter(Boolean)
    .join('\n\n');
  const cours = [
    `📖 La Parachat ${paracha} en ${courses.length} cours : lequel choisissez-vous ?`,
    courses.map((c, i) => `${i + 1}. ${c.teacher} – ${c.text}`).join('\n'),
    '🎥 Tous les cours sur notre chaîne YouTube : lien en bio.\n👇 Répondez par le numéro de votre choix en commentaire !',
    tags,
  ].join('\n\n');
  return { carrousel, cours };
}

function Preview({ visual, name }: { visual: Visual; name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      const [img] = await Promise.all([loadWordmark(), loadFonts()]);
      const c = ref.current;
      if (!live || !c) return;
      c.width = W;
      c.height = H;
      visual.draw(c.getContext('2d')!, img);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [visual]);
  const download = () => {
    const a = document.createElement('a');
    a.href = ref.current!.toDataURL('image/jpeg', 0.92);
    a.download = `${name}-${visual.key}.jpg`;
    a.click();
  };
  return (
    <figure className="min-w-0">
      <canvas ref={ref} width={W} height={H} data-visual={visual.key} className="h-auto w-full rounded-lg border border-neutral-200 bg-neutral-100" role="img" aria-label={visual.label} />
      <figcaption className="mt-1 flex items-center justify-between gap-2 text-xs text-neutral-600">
        <span className="truncate">{visual.label}</span>
        <button type="button" className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary-700 hover:underline" onClick={download}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" /> JPG
        </button>
      </figcaption>
    </figure>
  );
}

export default function InstagramPanel({ paracha, author, insta, courses, date, onChange }: { paracha: string; author: string; insta: Insta; courses: Course[]; date: string; onChange: (patch: Partial<Insta>) => void }) {
  const visuals = useMemo(() => buildVisuals({ paracha, author, insta, courses }), [paracha, author, insta, courses]);
  const captions = useMemo(() => instaCaptions({ paracha, author, insta, courses }), [paracha, author, insta, courses]);
  const [copied, setCopied] = useState('');
  const name = `lilmod-instagram-${date}`;

  const downloadAll = () => {
    document.querySelectorAll<HTMLCanvasElement>('canvas[data-visual]').forEach((c, i) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = c.toDataURL('image/jpeg', 0.92);
        a.download = `${name}-${c.dataset.visual}.jpg`;
        a.click();
      }, i * 300);
    });
  };
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      /* presse-papiers indisponible : le texte reste sélectionnable */
    }
  };
  const field = (key: keyof Insta, label: string, hint?: string, rows = 0, dir?: 'rtl') => (
    <Field label={label} htmlFor={`ig-${key}`} hint={hint}>
      {rows ? (
        <textarea id={`ig-${key}`} rows={rows} dir={dir} className="field" value={String(insta[key] ?? '')} onChange={(e) => onChange({ [key]: e.target.value })} />
      ) : (
        <input id={`ig-${key}`} dir={dir} className="field" value={String(insta[key] ?? '')} onChange={(e) => onChange({ [key]: e.target.value })} />
      )}
    </Field>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-neutral-600">
        Carrousel tiré du « petit mot sur la paracha », post des cours et témoignage, au format Instagram (1080 × 1350) avec le logo LILMOD. Reprenez uniquement des phrases du texte de l’auteur.
      </p>
      <div className="grid gap-3">
        {field('hook', 'Accroche (1re image)', 'Une question ou une phrase forte, ex. « Pourquoi Pharaon rêve-t-il comme un Hébreu ? »')}
        {field('subtitle', 'Sous-titre (facultatif)')}
        {field('verseHe', 'Verset en hébreu (facultatif)', undefined, 2, 'rtl')}
        {field('verseFr', 'Traduction du verset (facultatif)', undefined, 2)}
        {field('quote', 'Citation du texte (2e image)', 'Copiez une phrase exacte de l’article.', 3)}
        <Field label="Témoignage" htmlFor="ig-testimonial">
          <select id="ig-testimonial" className="field max-w-full" value={insta.testimonial} onChange={(e) => onChange({ testimonial: Number(e.target.value) })}>
            {TESTIMONIALS.map((t, i) => (
              <option key={t.name} value={i}>
                {t.name} : « {t.highlight} »
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {visuals.map((v) => (
          <Preview key={v.key} visual={v} name={name} />
        ))}
      </div>
      <button type="button" className={btn.accent} onClick={downloadAll}>
        <Download className="h-4 w-4" aria-hidden="true" /> Télécharger les 5 visuels
      </button>

      {(['carrousel', 'cours'] as const).map((k) => (
        <div key={k}>
          <div className="mb-1 flex items-center justify-between">
            <span className="field-label mb-0">{k === 'carrousel' ? 'Légende du carrousel' : 'Légende du post des cours'}</span>
            <button type="button" className={btn.outline} onClick={() => copy(k, captions[k])}>
              {copied === k ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied === k ? 'Copié' : 'Copier'}
            </button>
          </div>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-neutral-50 p-3 font-sans text-sm text-neutral-800">{captions[k]}</pre>
        </div>
      ))}
    </div>
  );
}
