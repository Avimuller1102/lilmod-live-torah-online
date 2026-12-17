/**
 * Mentions du jour (jeûne, fête…) pour la semaine affichée : elles apparaissent dans
 * le message WhatsApp, la newsletter et l'affiche, même un jour sans cours.
 */
import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { adminApi } from './api';
import { btn } from './ui';
import { addDaysToKey, formatDayKey } from '../../shared/time.js';

export default function DayNotesPanel({ weekStart, notes, flash, onSaved }: { weekStart: string; notes: Record<string, string>; flash: any; onSaved: () => void }) {
  const days = Array.from({ length: 6 }, (_, i) => addDaysToKey(weekStart, i));
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => setValues({ ...(notes || {}) }), [notes, weekStart]);

  const save = async () => {
    setBusy(true);
    try {
      const { settings } = await adminApi('GET', '/settings');
      const all: Record<string, string> = { ...(settings.weekly.dayNotes || {}) };
      for (const d of days) {
        const v = (values[d] || '').trim();
        if (v) all[d] = v;
        else delete all[d];
      }
      await adminApi('PUT', '/settings', { weekly: { ...settings.weekly, dayNotes: all } });
      flash.ok('Mentions du jour enregistrées : message, newsletter et affiche mis à jour.');
      onSaved();
    } catch (e: any) {
      flash.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-xs text-neutral-500">Ex. « Jeûne du 10 Tevet ». Affiché dans le message WhatsApp, la newsletter et l'affiche, même un jour sans cours.</p>
      {days.map((d) => (
        <label key={d} className="flex items-center gap-2 text-sm">
          <span className="w-28 shrink-0 font-semibold capitalize text-neutral-700">{formatDayKey(d).replace(/ \d{4}$/, '')}</span>
          <input className="field py-1.5" maxLength={80} value={values[d] || ''} onChange={(e) => setValues({ ...values, [d]: e.target.value })} placeholder="—" />
        </label>
      ))}
      <button type="button" className={btn.outline} disabled={busy} onClick={save}>
        <Save className="h-4 w-4" aria-hidden="true" /> Enregistrer
      </button>
    </div>
  );
}
