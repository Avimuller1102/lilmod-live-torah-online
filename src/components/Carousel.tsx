/**
 * Carrousel horizontal, comme sur mobile, à toutes les tailles d'écran :
 * on fait défiler du doigt (mobile) ou avec les flèches (ordinateur).
 * Les largeurs des cartes se règlent par taille d'écran (mobile / tablette / ordinateur).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type Props = {
  children: ReactNode;
  label: string;
  /** Largeur d'une carte sur ordinateur (ex. 3 cartes visibles). */
  lg?: string;
  /** Largeur d'une carte sur tablette. */
  sm?: string;
  /** Index de la carte à afficher en premier (ex. le jour en cours). */
  startIndex?: number;
  as?: 'div' | 'ol' | 'ul';
};

export default function Carousel({ children, label, lg = 'calc((100% - 2.5rem) / 3)', sm = 'calc((100% - 1.25rem) / 2)', startIndex = 0, as: Tag = 'div' }: Props) {
  const ref = useRef<HTMLElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    if (startIndex > 0) {
      // Après la mise en page : distance entre la première carte et la carte voulue.
      raf = requestAnimationFrame(() => {
        const first = el.children[0] as HTMLElement | undefined;
        const item = el.children[startIndex] as HTMLElement | undefined;
        if (first && item) el.scrollTo({ left: item.offsetLeft - first.offsetLeft });
        update();
      });
    }
    update();
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [update, startIndex]);

  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: 'smooth' });
  };

  const arrow = 'absolute top-1/2 z-10 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-neutral-200 bg-white text-primary-800 shadow-lg transition hover:border-accent-300 hover:text-accent-700 disabled:pointer-events-none disabled:opacity-0 lg:flex';

  return (
    <div className="relative">
      <Tag
        ref={ref as never}
        aria-label={label}
        className="carousel-all"
        style={{ '--cw-sm': sm, '--cw-lg': lg } as CSSProperties}
      >
        {children}
      </Tag>
      <button type="button" className={`${arrow} -left-6`} onClick={() => move(-1)} disabled={!canPrev} aria-label="Précédent">
        <ChevronLeft className="h-6 w-6" aria-hidden="true" />
      </button>
      <button type="button" className={`${arrow} -right-6`} onClick={() => move(1)} disabled={!canNext} aria-label="Suivant">
        <ChevronRight className="h-6 w-6" aria-hidden="true" />
      </button>
    </div>
  );
}
