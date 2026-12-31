interface DatumMarkProps {
  className?: string;
}

const DATUM_LOGO_SRC =
  '/assets/aistudio/Logotipo_D_luminoso_sobre_negro_632c7b26.png';

/** Datum luminous monochrome "D" emblem on obsidian dark ground. */
export function DatumMark({ className = 'w-8 h-8' }: DatumMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] border border-white/15 bg-black ${className}`}
    >
      <img
        src={DATUM_LOGO_SRC}
        alt=""
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover scale-[2.24] select-none pointer-events-none"
      />
    </span>
  );
}
