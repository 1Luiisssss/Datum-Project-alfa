import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import coverAtlas from '../assets/images/datum_cad_atlas_1798572179061.jpg';
import coverCanary from '../assets/images/datum_cad_canary_1798572178858.jpg';
import coverPlan from '../assets/images/datum_cad_plan_1798572179621.jpg';

interface LandingViewProps {
  onOpenPlan: () => void;
  onOpenCanary: () => void;
  onOpenAtlas: () => void;
  onReplayIntro: () => void;
  animateReturn?: boolean;
}

const WORDMARK_LETTERS = ['D', 'A', 'T', 'U', 'M'];
const LEAVE_MS = 270;

export function LandingView({
  onOpenPlan,
  onOpenCanary,
  onOpenAtlas,
  onReplayIntro,
  animateReturn = false,
}: LandingViewProps) {
  const wordWrapRef = useRef<HTMLDivElement>(null);
  const wordRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const [pickedId, setPickedId] = useState<'plan' | 'canary' | 'atlas' | null>(null);
  const [entering, setEntering] = useState(animateReturn);

  useEffect(() => {
    if (!entering) return;
    const t = window.setTimeout(() => setEntering(false), 680);
    return () => window.clearTimeout(t);
  }, [entering]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const wrap = wordWrapRef.current;
    const word = wordRef.current;
    if (!wrap || !word) return;

    let cancelled = false;
    let rafId = 0;
    let lastSize = -1;

    const fit = () => {
      if (cancelled) return;
      const boxW = wrap.clientWidth;
      if (boxW <= 0) return;
      const maxByHeight = Math.min(Math.max(window.innerHeight * 0.2, 76), 160);
      const maxByWidth = boxW * 0.24;
      const nextSize = Math.max(60, Math.floor(Math.min(maxByHeight, maxByWidth)));
      if (nextSize !== lastSize) {
        lastSize = nextSize;
        word.style.fontSize = `${nextSize}px`;
      }
    };

    const scheduleFit = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        fit();
      });
    };

    fit();
    const ro = new ResizeObserver(scheduleFit);
    ro.observe(wrap);
    window.addEventListener('resize', scheduleFit);
    document.fonts?.load?.('120px Anton').then(scheduleFit).catch(() => {});

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', scheduleFit);
    };
  }, []);

  // Safety fallback: never leave landing hidden if no preloader canvas is visible
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!document.documentElement.classList.contains('eye-loaded')) {
        const hasVisibleCanvas = Array.from(document.querySelectorAll('canvas')).some(
          (c) =>
            c.getAttribute('aria-hidden') === 'true' &&
            window.getComputedStyle(c).display !== 'none'
        );
        if (!hasVisibleCanvas) {
          document.documentElement.classList.add('eye-loaded');
        }
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, []);

  const handleSelect = (id: 'plan' | 'canary' | 'atlas', action: () => void) => {
    if (pickedId !== null) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      action();
      return;
    }
    setEntering(false);
    setPickedId(id);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      action();
    }, LEAVE_MS);
  };

  const cards = [
    {
      id: 'plan' as const,
      className: 'c-plan',
      index: '01',
      title: 'Plan',
      subtitle: 'Sube tu .litematic y obtén materiales, shulkers y recetas.',
      action: 'Ir a .litematic',
      img: coverPlan,
      alt: 'Plano técnico CAD isométrico de una tolva mecánica y módulos de almacenamiento',
      onClick: onOpenPlan,
    },
    {
      id: 'canary' as const,
      className: 'c-canary',
      index: '02',
      title: 'Canary',
      subtitle: 'Pruebas, casos de borde y regresiones de tus granjas.',
      action: 'Abrir Canary',
      img: coverCanary,
      alt: 'Plano técnico CAD de retícula circular y diagrama de pulsos de reloj',
      onClick: onOpenCanary,
    },
    {
      id: 'atlas' as const,
      className: 'c-atlas',
      index: '03',
      title: 'Atlas',
      subtitle: 'Portales, mapa de biomas y coordenadas del servidor.',
      action: 'Abrir Atlas',
      img: coverAtlas,
      alt: 'Plano técnico CAD topográfico con dos planos de portales unidos por un eje vectorial',
      onClick: onOpenAtlas,
    },
  ];

  const isLeaving = pickedId !== null;

  return (
    <section
      className={`datum-hero-stage flex min-h-[calc(100vh-4rem)] w-full flex-col justify-center px-4 py-6 sm:px-6 sm:py-8 ${
        isLeaving ? 'is-leaving' : entering ? 'is-entering' : ''
      }`}
      aria-label="Inicio de Datum"
    >
      <div className="mx-auto flex w-full max-w-[1060px] flex-col items-center">
        <div className="datum-hero-meta flex w-full flex-wrap items-center justify-between gap-2 pb-4 sm:pb-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#b2b2b8]/80">
          <span>Datum · Suite de Minecraft técnico</span>
          <button
            type="button"
            onClick={onReplayIntro}
            className="inline-flex items-center gap-1.5 text-[#f2f2f0]/75 hover:text-[#f2f2f0] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Ver intro</span>
          </button>
        </div>

        {/* Monumental DATUM wordmark */}
        <div ref={wordWrapRef} className="w-full overflow-hidden">
          <div
            ref={wordRef}
            aria-hidden="true"
            className="datum-hero-word w-full"
          >
            {WORDMARK_LETTERS.map((ch, idx) => (
              <span
                key={ch}
                style={{ '--ld': `${idx * 65}ms` } as CSSProperties}
              >
                {ch}
              </span>
            ))}
          </div>
        </div>

        {/* Three dedicated module cards: Plan · Canary · Atlas */}
        <div
          className="datum-hero-deck mt-2"
          aria-label="Secciones principales de Datum"
        >
          {cards.map((card) => {
            const stateClass =
              pickedId === card.id
                ? 'is-picked'
                : pickedId !== null
                ? 'is-dimmed'
                : '';
            return (
              <button
                key={card.id}
                type="button"
                disabled={isLeaving}
                onClick={() => handleSelect(card.id, card.onClick)}
                className={`datum-hero-cover ${card.className} ${stateClass} group`}
              >
                <img
                  src={card.img}
                  alt={card.alt}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#09090b]/95 via-[#09090b]/35 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.12em] uppercase text-[#e5a93c]">
                    <span>{card.index}</span>
                    <ArrowUpRight className="w-4 h-4 text-[#f2f2f0]/80 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#f2f2f0]" />
                  </div>
                  <span className="text-[24px] sm:text-[26px] font-bold leading-none tracking-[-0.03em] text-[#f2f2f0]">
                    {card.title}
                  </span>
                  <span className="mt-0.5 text-[12px] sm:text-[12.5px] leading-[1.35] text-[#c4c4cc]/90">
                    {card.subtitle}
                  </span>
                  <span className="mt-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#e5a93c] group-hover:text-[#f2f2f0]">
                    {card.action} →
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
