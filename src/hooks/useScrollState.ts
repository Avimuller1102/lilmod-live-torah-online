import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Suivi du défilement sans re-rendu à chaque image :
 * - `scrolled` (> 20 px) et `farDown` (> 900 px) ne changent d'état React qu'au franchissement du seuil ;
 * - la barre de progression est mise à jour directement sur l'élément (transform), hors React.
 * Une seule écoute passive, regroupée par requestAnimationFrame, sans lecture de mise en page.
 */
export function useScrollState(): { scrolled: boolean; farDown: boolean; progressRef: RefObject<HTMLDivElement> } {
  const [scrolled, setScrolled] = useState(false);
  const [farDown, setFarDown] = useState(false);
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    let max = 0;
    const measure = () => {
      max = document.documentElement.scrollHeight - window.innerHeight;
    };
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      setScrolled(y > 20);
      setFarDown(y > 900);
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    const onResize = () => {
      measure();
      onScroll();
    };

    measure();
    update();
    // La hauteur de la page change quand les sections se chargent : on la remesure sans écouter chaque image.
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    observer?.observe(document.body);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return { scrolled, farDown, progressRef };
}
