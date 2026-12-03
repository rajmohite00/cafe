'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import styles from './Hero.module.css';

/* ══════════════════════════════════════════════
   CONSTANTS — tune to your frame set
══════════════════════════════════════════════ */
const FIRST_FRAME  = 1;
const TOTAL_FRAMES = 240;
const STEAM_FROM   = 220;
const FPS          = 18;
const BASE_URL     = '/coffee-frames/ezgif-frame-';
const EXT          = '.jpg';

function pad3(n: number) { return String(n).padStart(3, '0'); }
function url(n: number)  { return `${BASE_URL}${pad3(n)}${EXT}`; }

/* ══════════════════════════════════════════════
   Progressive frame preloader + canvas player hook
   Shows frame 1 immediately instead of blocking on all 240 frames
══════════════════════════════════════════════ */
function useCoffeePlayer(canvasRef: React.RefObject<HTMLCanvasElement | null>) {
  const [ready, setReady] = useState(false);
  const imgsRef = useRef<(HTMLImageElement | null)[]>(new Array(TOTAL_FRAMES).fill(null));

  useEffect(() => {
    let cancelled = false;
    const imgs = imgsRef.current;

    const loadFrame = (n: number) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = url(n);
        img.onload = img.onerror = () => {
          if (!cancelled) {
            imgs[n - FIRST_FRAME] = img;
            if (n === FIRST_FRAME) setReady(true);
          }
          resolve();
        };
      });

    const streamFrames = async () => {
      // Load frame 1 immediately for instant first paint
      await loadFrame(FIRST_FRAME);

      // Load remaining frames in small batches so network isn't saturated
      const batchSize = 12;
      for (let start = FIRST_FRAME + 1; start <= TOTAL_FRAMES && !cancelled; start += batchSize) {
        const batch: Promise<void>[] = [];
        for (let n = start; n < start + batchSize && n <= TOTAL_FRAMES; n++) {
          batch.push(loadFrame(n));
        }
        await Promise.all(batch);
      }
    };

    streamFrames();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imgs = imgsRef.current;
    const steamIdx = STEAM_FROM - FIRST_FRAME;
    let lastValidImg = imgs[0];

    if (lastValidImg?.naturalWidth) {
      canvas.width = lastValidImg.naturalWidth;
      canvas.height = lastValidImg.naturalHeight;
      ctx.drawImage(lastValidImg, 0, 0, canvas.width, canvas.height);
    }

    let frameIdx = 0;
    let phase: 'fill' | 'steam' = 'fill';

    const interval = setInterval(() => {
      const candidate = imgs[frameIdx];
      if (candidate?.complete && candidate.naturalWidth) {
        lastValidImg = candidate;
        if (canvas.width !== candidate.naturalWidth) {
          canvas.width = candidate.naturalWidth;
          canvas.height = candidate.naturalHeight;
        }
        ctx.drawImage(candidate, 0, 0, canvas.width, canvas.height);

        if (phase === 'fill') {
          frameIdx++;
          if (frameIdx >= TOTAL_FRAMES) {
            phase = 'steam';
            frameIdx = steamIdx;
          }
        } else {
          frameIdx++;
          if (frameIdx >= TOTAL_FRAMES) frameIdx = steamIdx;
        }
      }
    }, 1000 / FPS);

    return () => clearInterval(interval);
  }, [ready, canvasRef]);

  return ready;
}

export default function Hero() {
  const heroRef    = useRef<HTMLElement>(null);
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const textRef    = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const mxRef      = useRef(0);
  const myRef      = useRef(0);
  const rafRef     = useRef<number>(0);

  const ready = useCoffeePlayer(canvasRef);

  const onMouse = useCallback((e: MouseEvent) => {
    const r = heroRef.current?.getBoundingClientRect();
    if (!r) return;
    mxRef.current = ((e.clientX - r.left) / r.width  - 0.5) * 2;
    myRef.current = ((e.clientY - r.top)  / r.height - 0.5) * 2;
  }, []);

  useEffect(() => {
    let alive = true;
    const loop = () => {
      if (!alive) return;
      const y = window.scrollY;
      const h = heroRef.current?.offsetHeight ?? window.innerHeight;
      const p = Math.min(y / h, 1);
      const mx = mxRef.current, my = myRef.current;

      if (textRef.current) {
        textRef.current.style.transform =
          `translateY(${y * 0.12 + my * 6}px) translateX(${mx * 10}px)`;
        textRef.current.style.opacity = String(Math.max(0, 1 - p * 2));
      }

      if (overlayRef.current) {
        const extra = p * 0.25;
        overlayRef.current.style.opacity = String(0.48 + extra);
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    window.addEventListener('mousemove', onMouse, { passive: true });
    return () => {
      alive = false;
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('mousemove', onMouse);
    };
  }, [onMouse]);

  return (
    <section ref={heroRef} id="hero" className={styles.hero}>
      <div className={styles.canvasWrap}>
        {!ready && (
          <div className={styles.loadScreen} aria-hidden="true">
            <div className={styles.loadRing} />
            <p className={styles.loadTxt}>Brewing your experience…</p>
          </div>
        )}
        <canvas
          ref={canvasRef}
          className={`${styles.canvas} ${ready ? styles.canvasVisible : ''}`}
          aria-hidden="true"
        />
      </div>

      <div ref={overlayRef} className={styles.overlay} aria-hidden="true" />
      <div className={styles.gradLeft}   aria-hidden="true" />
      <div className={styles.gradBottom} aria-hidden="true" />

      <div ref={textRef} className={styles.content}>
        <h1 className={styles.headline}>
          The Perfect<br />
          <em className={styles.accent}>Aroma</em>
          <span className={styles.dimAnd}> &amp; </span>
          <em>Ambiance</em>
        </h1>

        <div className={styles.divider} />

        <p className={styles.sub}>
          Ethically sourced, hand-crafted with love — every sip tells
          the story of our roots. Experience India&apos;s finest café culture.
        </p>

        <div className={styles.stats}>
          {[
            { n: '10K+', l: 'Happy Customers' },
            { n: '50+',  l: 'Specialty Drinks' },
            { n: '15+',  l: 'Years of Craft' },
          ].map(s => (
            <div key={s.l} className={styles.stat}>
              <span className={styles.statNum}>{s.n}</span>
              <span className={styles.statLbl}>{s.l}</span>
            </div>
          ))}
        </div>

        <div className={styles.ctas}>
          <a href="#menu"        className={styles.ctaBtn}   id="hero-explore">
            Explore Menu →
          </a>
          <a href="#reservation" className={styles.ctaGhost} id="hero-reserve">
            Book a Table
          </a>
        </div>
      </div>

      <div className={styles.scrollHint} aria-hidden="true">
        <div className={styles.scrollLine} />
        <span className={styles.scrollTxt}>Scroll</span>
      </div>

      <div className={styles.wave} aria-hidden="true">
        <svg viewBox="0 0 1440 90" preserveAspectRatio="none">
          <path d="M0,45 C360,90 720,0 1080,45 C1260,68 1380,30 1440,45 L1440,90 L0,90Z"
            fill="#E8D9BB"/>
        </svg>
      </div>
    </section>
  );
}
