import { useId } from 'react';
import { UNIT } from './pool';
import { overviewAmount } from './amounts';

// A continuous scale: there is no artificial payout threshold or timer.
export function PyramidMark({ value }: { value: bigint }) {
  const id = useId();
  const level = Number(value) / Number(value + 10n * UNIT);
  return (
    <figure className="pyramid-figure">
      <svg className="pilot-pyramid" viewBox="0 0 260 210" aria-hidden="true">
        <defs>
          <linearGradient id={id + 'front'} x2="0.35" y2="1">
            <stop stopColor="#f4e4ff" />
            <stop offset="1" stopColor="#b697ee" />
          </linearGradient>
          <linearGradient id={id + 'side'} x2="0" y2="1">
            <stop stopColor="#bda1ea" />
            <stop offset="1" stopColor="#7856ad" />
          </linearGradient>
          <clipPath id={id + 'fill'}>
            <rect
              width="260"
              height="210"
              style={{ transform: 'translateY(' + (195 - level * 180) + 'px)' }}
            />
          </clipPath>
        </defs>
        <ellipse cx="130" cy="185" rx="96" ry="15" fill="#17131c" opacity=".55" />
        <g strokeLinejoin="round" strokeWidth="2">
          <path d="M130 14 17 147 144 190Z" fill="#67547f" stroke="#a795bc" />
          <path d="M130 14 144 190 243 138Z" fill="#443659" stroke="#9480aa" />
          <g clipPath={'url(#' + id + 'fill)'}>
            <path d="M130 14 17 147 144 190Z" fill={'url(#' + id + 'front)'} />
            <path d="M130 14 144 190 243 138Z" fill={'url(#' + id + 'side)'} />
          </g>
          <path d="M17 147 130 14 144 190Z" stroke="#edddff" fill="none" opacity=".75" />
          <path
            d="M45 114 140.5 146 215 107M73.5 80.5 137 102 186.5 76M102 47 133.5 58 158 45"
            fill="none"
            stroke="#211d25"
            strokeLinecap="round"
            strokeWidth="8"
          />
          <path
            d="M47 109 140 141 212 102M76 76 137 97 184 71M105 43 133 53 155 41"
            fill="none"
            stroke="#faefff"
            opacity=".55"
          />
          <path
            className="pyramid-tip"
            d="M130 14 105 43 133 53 155 41Z"
            fill={'url(#' + id + 'front)'}
            stroke="#e5d6ff"
          />
          <path className="pyramid-tip" d="M130 14 133 53 155 41Z" fill="#9475bd" />
        </g>
      </svg>
      {value > 0n && (
        <figcaption>
          {overviewAmount(value)} <span>игр. GRAM в пуле</span>
        </figcaption>
      )}
    </figure>
  );
}
