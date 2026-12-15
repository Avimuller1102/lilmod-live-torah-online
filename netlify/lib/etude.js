/**
 * Étude de la semaine (« Un petit mot sur la paracha ») publiée sur le site, à imprimer ou télécharger en PDF.
 * Le texte arrive déjà structuré depuis l'administration (lecture du Word dans le navigateur).
 */
import { readJSON, writeJSON } from './store.js';
import { etudeSchema, parse } from './schemas.js';

export const etudeSlug = (paracha, year) =>
  `${String(paracha)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'etude'}-${year}`;

export async function saveEtude(input, user, base) {
  const data = parse(etudeSchema, input || {});
  const slug = etudeSlug(data.paracha, new Date().getFullYear());
  await writeJSON(`etude-${slug}`, { ...data, slug, updatedAt: new Date().toISOString(), updatedBy: user || '' });
  return { slug, url: `${base}/etude/${slug}` };
}

export async function getEtude(slug) {
  const clean = String(slug || '').replace(/[^a-z0-9-]/g, '').slice(0, 80);
  if (!clean) return null;
  const etude = await readJSON(`etude-${clean}`, null);
  if (!etude) return null;
  const { updatedBy, ...publicData } = etude;
  void updatedBy;
  return publicData;
}
