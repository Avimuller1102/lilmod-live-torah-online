/**
 * Accueil — « Ils nous accompagnent » : les partenaires de LILMOD.
 * Logos en cartes blanches ; carrousel au doigt sur mobile, ligne complète sur ordinateur.
 */
const PARTNERS: { name: string; logo: string; url?: string; wide?: boolean }[] = [
  { name: 'Torah MiTzion', logo: '/images/partners/lilmod-fleur.webp' },
  { name: 'Midreshet Yehouda-Manitou', logo: '/images/partners/manitou.webp', url: 'https://midreshet-manitou.org' },
  { name: 'Houg Benno Gross', logo: '/images/partners/houg-affiche.webp', wide: true },
  { name: 'Emounah Chelema', logo: '/images/partners/emouna-chelema.webp', url: 'https://orotemouna.com' },
  { name: "Manitou l'hébreu", logo: '/images/partners/manitou-hebreu.webp', url: 'https://manitou-lhebreu.com' },
  { name: 'KKL-JNF', logo: '/images/partners/kkl.webp' },
];

export default function Partners() {
  return (
    <section aria-labelledby="partenaires-title" className="border-y border-neutral-200/70 bg-white py-10 md:py-14">
      <div className="container-custom">
        <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-accent-700">Partenaires</p>
        <h2 id="partenaires-title" className="mt-2 text-center font-display text-2xl font-semibold text-neutral-950 md:text-3xl">
          Ils nous accompagnent
        </h2>
        <ul className="carousel-sm mt-8 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
          {PARTNERS.map((p) => {
            const inner = (
              <>
                <span className="flex h-20 w-full items-center justify-center">
                  <img
                    src={p.logo}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className={`max-h-20 object-contain transition duration-300 group-hover:scale-105 ${p.wide ? 'max-w-[150px]' : 'max-w-[90px]'}`}
                  />
                </span>
                <span className="mt-3 block text-center text-sm font-semibold leading-snug text-neutral-800">{p.name}</span>
              </>
            );
            const cls = 'group flex h-full flex-col items-center rounded-2xl border border-neutral-200/80 bg-white p-4 transition hover:border-accent-300 hover:shadow-[0_18px_40px_-30px_rgba(16,36,61,0.5)]';
            return (
              <li key={p.name} className="!basis-[46%] sm:!basis-auto">
                {p.url ? (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className={cls} aria-label={`${p.name} (nouvel onglet)`}>
                    {inner}
                  </a>
                ) : (
                  <div className={cls}>{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
