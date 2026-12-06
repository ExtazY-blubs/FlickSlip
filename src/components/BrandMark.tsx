interface BrandMarkProps {
  className?: string;
}

/**
 * Precision 3x3 dot-matrix hardware monogram with a single Nothing Signal Red focal dot.
 */
export function BrandMark({ className = 'w-5 h-5' }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="5" cy="5" r="2.1" className="fill-current opacity-85" />
      <circle cx="12" cy="5" r="2.1" className="fill-current opacity-40" />
      <circle cx="19" cy="5" r="2.1" fill="#E11D48" />
      <circle cx="5" cy="12" r="2.1" className="fill-current opacity-40" />
      <circle cx="12" cy="12" r="2.1" className="fill-current opacity-90" />
      <circle cx="19" cy="12" r="2.1" className="fill-current opacity-40" />
      <circle cx="5" cy="19" r="2.1" className="fill-current opacity-85" />
      <circle cx="12" cy="19" r="2.1" className="fill-current opacity-40" />
      <circle cx="19" cy="19" r="2.1" className="fill-current opacity-85" />
    </svg>
  );
}
