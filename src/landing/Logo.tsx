import { ROAD, TALL, WIDE } from './logo';

/** The wordmark. Text takes currentColor; the dot stays red on every background. */
export function Logo({ tall = false, className }: { tall?: boolean; className?: string }) {
  const l = tall ? TALL : WIDE, [x, y, r] = l.dot;
  return (
    <svg className={className} viewBox={`0 0 ${l.w} ${l.h}`} role="img" aria-label="Explore SG">
      <path d={l.d} fill="currentColor" />
      <g transform={`translate(${x - r} ${y - r}) scale(${r / 50})`}>
        <clipPath id={tall ? 'dot-tall' : 'dot-wide'}><circle cx="50" cy="50" r="50" /></clipPath>
        <circle className="dot" cx="50" cy="50" r="50" fill="#e0342b" />
        <path clipPath={`url(#${tall ? 'dot-tall' : 'dot-wide'})`} d={ROAD} fill="#fff" />
      </g>
    </svg>
  );
}
