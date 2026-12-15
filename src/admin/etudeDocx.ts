/**
 * Lecture d'un fichier Word (.docx) dans le navigateur, sans bibliothèque ni service externe :
 * dézippage avec DecompressionStream, lecture du XML avec DOMParser.
 * Le texte devient une structure simple (paragraphes, passages en gras/italique, notes) :
 * aucun HTML n'est conservé, la page publique la réaffiche elle-même.
 */
export type EtudeRun = { t: string; b?: boolean; i?: boolean; u?: boolean; sup?: boolean; fn?: number };
export type EtudeParagraph = { dir: 'ltr' | 'rtl'; align?: 'center'; runs: EtudeRun[] };
export type EtudeContent = { paracha: string; paragraphs: EtudeParagraph[]; notes: { n: number; paragraphs: EtudeParagraph[] }[] };

async function unzip(buffer: ArrayBuffer, wanted: string[]): Promise<Record<string, string>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Ce fichier n’est pas un document Word (.docx).');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out: Record<string, string> = {};
  for (let k = 0; k < count; k++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted.includes(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.slice(start, start + size);
    if (method === 0) out[name] = new TextDecoder().decode(data);
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      out[name] = await new Response(stream).text();
    }
  }
  return out;
}

const kids = (el: Element) => Array.from(el.children);
const on = (rPr: Element | undefined, ...names: string[]) =>
  names.some((n) => {
    const e = rPr && kids(rPr).find((c) => c.localName === n);
    if (!e) return false;
    const v = e.getAttributeNS(e.namespaceURI, 'val') ?? e.getAttribute('w:val');
    return v === null || !['0', 'false', 'none'].includes(v);
  });

const HEBREW = /[֐-׿]/g;
const LATIN = /[A-Za-zÀ-ÿ]/g;

function paragraph(p: Element, noteNumber: (id: string) => number | undefined): EtudeParagraph {
  const runs: EtudeRun[] = [];
  const push = (r: EtudeRun) => {
    const last = runs[runs.length - 1];
    if (last && !last.fn && !r.fn && last.b === r.b && last.i === r.i && last.u === r.u && last.sup === r.sup) last.t += r.t;
    else runs.push(r);
  };
  const walk = (el: Element) => {
    for (const c of kids(el)) {
      const n = c.localName;
      if (n === 'r') {
        const rPr = kids(c).find((x) => x.localName === 'rPr');
        const valign = rPr && kids(rPr).find((x) => x.localName === 'vertAlign');
        // bCs / iCs (« écriture complexe ») ne concernent que l'hébreu : Word les met souvent sur tout le texte.
        const runText = kids(c).filter((x) => x.localName === 't').map((x) => x.textContent || '').join('');
        const hebrewRun = (runText.match(HEBREW)?.length || 0) > (runText.match(LATIN)?.length || 0);
        const fmt = {
          b: on(rPr, 'b') || (hebrewRun && on(rPr, 'bCs')) || undefined,
          i: on(rPr, 'i') || (hebrewRun && on(rPr, 'iCs')) || undefined,
          u: on(rPr, 'u') || undefined,
          sup: (valign && /superscript/.test(valign.getAttribute('w:val') || '')) || undefined,
        };
        for (const x of kids(c)) {
          if (x.localName === 't') push({ ...fmt, t: x.textContent || '' });
          else if (x.localName === 'tab') push({ ...fmt, t: ' ' });
          else if (x.localName === 'br' || x.localName === 'cr') push({ ...fmt, t: '\n' });
          else if (x.localName === 'noBreakHyphen') push({ ...fmt, t: '-' });
          else if (x.localName === 'footnoteReference') {
            const num = noteNumber(x.getAttribute('w:id') || '');
            if (num) runs.push({ t: '', fn: num });
          }
        }
      } else if (['hyperlink', 'smartTag', 'ins', 'sdt', 'sdtContent', 'fldSimple', 'customXml'].includes(n)) walk(c);
    }
  };
  walk(p);
  for (const r of runs) {
    for (const k of ['b', 'i', 'u', 'sup'] as const) if (!r[k]) delete r[k];
  }
  const text = runs.map((r) => r.t).join('');
  const pPr = kids(p).find((x) => x.localName === 'pPr');
  const jc = pPr && kids(pPr).find((x) => x.localName === 'jc')?.getAttribute('w:val');
  // Sens de lecture d'après le texte lui-même (le réglage « bidi » de Word est souvent mis sur des paragraphes français).
  const rtl = (text.match(HEBREW)?.length || 0) > (text.match(LATIN)?.length || 0);
  return { dir: rtl ? 'rtl' : 'ltr', ...(jc === 'center' ? { align: 'center' as const } : {}), runs };
}

const isEmpty = (p: EtudeParagraph) => !p.runs.some((r) => r.fn || r.t.trim());

/** Retire les paragraphes vides en tête, en fin, et les doublons de lignes vides. */
function tidy(list: EtudeParagraph[]) {
  const out: EtudeParagraph[] = [];
  for (const p of list) {
    if (isEmpty(p) && (!out.length || isEmpty(out[out.length - 1]))) continue;
    out.push(p);
  }
  while (out.length && isEmpty(out[out.length - 1])) out.pop();
  return out;
}

export async function readEtudeDocx(file: File): Promise<EtudeContent> {
  if (file.size > 15_000_000) throw new Error('Fichier trop lourd (15 Mo maximum).');
  const files = await unzip(await file.arrayBuffer(), ['word/document.xml', 'word/footnotes.xml']);
  if (!files['word/document.xml']) throw new Error('Document Word illisible.');
  const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
  const doc = xml(files['word/document.xml']);
  const body = Array.from(doc.getElementsByTagNameNS('*', 'body'))[0];
  if (!body) throw new Error('Document Word illisible.');

  // Notes numérotées dans l'ordre où elles apparaissent dans le texte.
  const numbers = new Map<string, number>();
  for (const ref of Array.from(body.getElementsByTagNameNS('*', 'footnoteReference'))) {
    const id = ref.getAttribute('w:id') || '';
    if (id && !numbers.has(id)) numbers.set(id, numbers.size + 1);
  }
  const noteNumber = (id: string) => numbers.get(id);

  const blocks = Array.from(body.getElementsByTagNameNS('*', 'p')).filter((p) => p.parentElement?.localName !== 'txbxContent');
  let paragraphs = tidy(blocks.map((p) => paragraph(p, noteNumber)));

  // Ligne d'introduction « Un petit mot sur la paracha de la semaine – Vayigash » : on la retire et on en tire la paracha.
  let paracha = '';
  const first = paragraphs[0]?.runs.map((r) => r.t).join('').trim() || '';
  if (/^un petit mot/i.test(first)) {
    paracha = first.split(/[–—-]/).pop()!.trim();
    paragraphs = tidy(paragraphs.slice(1));
  }

  const notes: EtudeContent['notes'] = [];
  if (files['word/footnotes.xml']) {
    for (const fn of Array.from(xml(files['word/footnotes.xml']).getElementsByTagNameNS('*', 'footnote'))) {
      const n = numbers.get(fn.getAttribute('w:id') || '');
      if (!n || fn.getAttribute('w:type')) continue;
      notes.push({ n, paragraphs: tidy(Array.from(fn.getElementsByTagNameNS('*', 'p')).map((p) => paragraph(p, noteNumber))) });
    }
    notes.sort((a, b) => a.n - b.n);
  }
  if (!paragraphs.length) throw new Error('Le document est vide.');
  return { paracha, paragraphs, notes };
}
