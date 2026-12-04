import { useEffect, useRef } from 'react';

type Mood = 'hello' | 'ready' | 'watch' | 'think' | 'wait' | 'proud' | 'gentle' | 'paint';

/** Decorative only: never reads input values, moves focus or consumes a gesture. */
export function LoopMascot({
  mood = 'ready',
  className = '',
}: {
  mood?: Mood;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let timer = 0,
      frame = 0,
      visible = true,
      x = 0,
      y = 0;
    function active() {
      return visible && !document.hidden && !motion?.matches && !el!.closest('[inert], [hidden]');
    }
    function reset() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      delete el!.dataset.gesture;
      el!.style.removeProperty('--gaze-x');
      el!.style.removeProperty('--gaze-y');
    }
    function sync() {
      el!.dataset.still = String(!active());
      if (!active()) reset();
    }
    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
          })
        : null;
    observer?.observe(el);
    function gesture(name: string) {
      if (!active()) return;
      if (name === 'tap' && el!.dataset.gesture === 'tap')
        el!
          .querySelector('.loop-breathe')
          ?.getAnimations?.()
          .forEach((animation) => {
            animation.currentTime = 0;
          });
      el!.dataset.gesture = name;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        delete el!.dataset.gesture;
      }, 650);
    }
    function look(e: PointerEvent) {
      if (!active()) return;
      x = e.clientX;
      y = e.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const r = el!.getBoundingClientRect(),
          clamp = (v: number) => Math.max(-1, Math.min(1, v));
        el!.style.setProperty('--gaze-x', clamp((x - r.left - r.width / 2) / 100) * 2.7 + 'px');
        el!.style.setProperty('--gaze-y', clamp((y - r.top - r.height / 2) / 100) * 1.8 + 'px');
      });
    }
    const tap = (e: PointerEvent) => {
      look(e);
      gesture('tap');
    };
    const focus = (e: Event) => {
      if (e.target instanceof Element && e.target.matches('input,textarea,select'))
        gesture('focus');
    };
    const type = () => gesture('focus');
    const scroll = () => {
      if (el.dataset.gesture !== 'scroll') gesture('scroll');
    };
    const scope =
      el.closest(
        'dialog, [role="dialog"], .sheet, .result-overlay, .screen, .onboarding, .s2, main',
      ) ?? el;
    const events = new AbortController(),
      opts = { passive: true, capture: true, signal: events.signal };
    scope.addEventListener('pointermove', look as EventListener, opts);
    scope.addEventListener('pointerdown', tap as EventListener, opts);
    scope.addEventListener('focusin', focus, opts);
    scope.addEventListener('input', type, opts);
    scope.addEventListener('scroll', scroll, opts);
    document.addEventListener('visibilitychange', sync, opts);
    motion?.addEventListener?.('change', sync);
    sync();
    return () => {
      events.abort();
      observer?.disconnect();
      motion?.removeEventListener?.('change', sync);
      reset();
    };
  }, []);
  return (
    <span ref={ref} className={'loop-actor ' + className} data-mood={mood} aria-hidden="true">
      <svg viewBox="0 0 144 148" fill="none" focusable="false">
        <ellipse
          className="loop-shadow"
          cx="72"
          cy="137"
          rx="44"
          ry="5"
          fill="#18121e"
          opacity=".37"
        />
        <g
          className="loop-pose"
          stroke="#453944"
          strokeWidth="3.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <g className="loop-breathe">
            <g className="loop-leg left">
              <path d="m54 109-3 17c-9-1-20 2-20 6 0 5 20 6 26 2l8-23" fill="#f4dfb9" />
            </g>
            <g className="loop-leg right">
              <path d="m87 109 4 16c9-1 21 2 21 7 0 4-20 5-27 1l-9-21" fill="#ffeac9" />
            </g>
            <g className="loop-arm left">
              <path d="M37 77C21 78 13 91 20 98c4 5 9 5 12 2 2-2-1-5-3-7l12-7" fill="#f8e4c3" />
            </g>
            <g className="loop-arm right">
              <path
                d="M106 77c11-5 15-10 17-15 1-4 5-4 6 0l-1 7c5-2 8 1 6 5-4 8-14 15-25 16"
                fill="#fff0d6"
              />
            </g>
            <path
              fillRule="evenodd"
              d="M117 70c2 33-14 55-43 57-31 1-52-18-53-48-2-27 10-56 31-67 12-6 25-4 33 0 18 9 30 32 32 58ZM88 74c-2-14-10-25-21-26-12-2-21 12-21 29 0 17 11 29 25 29 13-1 19-15 17-32Z"
              fill="#ffeacb"
            />
            <path d="M30 93c7 20 23 29 42 28" stroke="#e4c8a4" strokeWidth="5" />
            <path d="M36 43c4-11 10-18 16-22" stroke="#fff8e9" strokeWidth="5" />
            <g className="loop-eyes">
              <g className="loop-blink">
                <ellipse cx="75" cy="30" rx="9" ry="11" fill="#fff9ed" strokeWidth="2.2" />
                <ellipse cx="94" cy="36" rx="8.5" ry="10.2" fill="#fff9ed" strokeWidth="2.2" />
                <g className="loop-pupils" fill="#392f39" stroke="none">
                  <ellipse cx="78" cy="30" rx="4.6" ry="6.6" />
                  <ellipse cx="97" cy="36" rx="4.2" ry="6" />
                  <g fill="#fff">
                    <circle cx="79" cy="27" r="1.6" />
                    <circle cx="98" cy="33" r="1.5" />
                  </g>
                </g>
              </g>
              <path className="loop-brow" d="M66 16q6-5 13-2m11 6q6-1 10 4" strokeWidth="3.2" />
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
}
