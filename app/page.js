'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { PROJECTS } from './data/projects';



// ── WORLD MODE HOOK ───────────────────────────────────────────────────────────

function useWorldMode() {
  const [mode, setMode] = useState('chaos');

  useEffect(() => {
    const saved = localStorage.getItem('site-mode');
    if (saved) setMode(saved);
  }, []);

  const updateMode = useCallback((m) => {
    setMode(m);
    localStorage.setItem('site-mode', m);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-mode', mode);
  }, [mode]);

  return { mode, updateMode };
}

// ── MODE SWITCHER UI ──────────────────────────────────────────────────────────

function ModeSwitcher({ mode, updateMode }) {
  const modes = [
    { id: 'professional', label: '◼ Pro', title: 'Professional' },
    { id: 'chaos', label: '⚡ Chaos', title: 'Chaos' },
  ];
  return (
    <div className="mode-switcher" aria-label="Site mode">
      {modes.map((m) => (
        <button
          key={m.id}
          type="button"
          className={`mode-btn${mode === m.id ? ' active' : ''}`}
          onClick={() => updateMode(m.id)}
          title={m.title}
          aria-pressed={mode === m.id}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

// ── TILT HOOK ─────────────────────────────────────────────────────────────────
// Tracks pointer position over a card and exposes it as CSS custom properties
// so hover-capable, non-touch pointers get a live tilt + light-reflection
// response. On touch devices, or when the browser can't hover, or when the
// user prefers reduced motion, this is a no-op and cards fall back to the
// static CSS hover transform.

function useTilt() {
  const capable = useRef(null);
  const raf = useRef(null);
  const pending = useRef(null);

  const isCapable = () => {
    if (capable.current === null) {
      capable.current =
        typeof window !== 'undefined' &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return capable.current;
  };

  const flush = () => {
    raf.current = null;
    const p = pending.current;
    if (!p) return;
    // Chaos mode drives its own fixed bounce transform on these cards and
    // never reads --tilt-x/--tilt-y, so writing them there only forces
    // pointless style recalculation on every mousemove (and can visibly
    // fight the elastic hover transition). Skip entirely in that mode.
    if (document.documentElement.getAttribute('data-mode') === 'chaos') return;
    p.el.style.setProperty('--tilt-x', p.tiltX);
    p.el.style.setProperty('--tilt-y', p.tiltY);
    p.el.style.setProperty('--glow-x', p.glowX);
    p.el.style.setProperty('--glow-y', p.glowY);
  };

  // Batched to at most once per animation frame — raw mousemove can fire
  // far faster than the display refreshes, and writing the custom
  // properties that often just churns style recalculation without any
  // visible benefit, which is what made the tilt feel jittery.
  const onMouseMove = useCallback((e) => {
    if (!isCapable()) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    pending.current = {
      el,
      tiltX: `${((py - 0.5) * -6).toFixed(2)}deg`,
      tiltY: `${((px - 0.5) * 8).toFixed(2)}deg`,
      glowX: `${(px * 100).toFixed(1)}%`,
      glowY: `${(py * 100).toFixed(1)}%`,
    };
    if (raf.current === null) raf.current = requestAnimationFrame(flush);
  }, []);

  const onMouseLeave = useCallback((e) => {
    if (raf.current !== null) { cancelAnimationFrame(raf.current); raf.current = null; }
    pending.current = null;
    const el = e.currentTarget;
    el.style.removeProperty('--tilt-x');
    el.style.removeProperty('--tilt-y');
  }, []);

  return { onMouseMove, onMouseLeave };
}

// ── STAR FIELD ────────────────────────────────────────────────────────────────
// Calm, slowly-alive background behind the content:
//   - a denser field of small stars in three depth layers that drift upward
//     very slowly (nearer layers a little faster, for subtle parallax)
//   - gentle twinkle on a fraction of the stars
//   - a rare, faint shooting star every ~10-20s
// Everything stays low-opacity so it never competes with the text. With
// prefers-reduced-motion it draws one static frame and stops.

function StarField() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // speed is px per second for each depth layer
    const LAYERS = [
      { speed: 2, rMin: 0.3, rMax: 0.8, aMin: 0.12, aMax: 0.28 },
      { speed: 4, rMin: 0.5, rMax: 1.1, aMin: 0.18, aMax: 0.36 },
      { speed: 7, rMin: 0.8, rMax: 1.5, aMin: 0.25, aMax: 0.45 },
    ];
    let w = 0;
    let h = 0;
    let stars = [];
    let shooting = null;
    let nextShootAt = 0;
    let last = 0;
    let raf = null;
    let dark = document.documentElement.getAttribute('data-theme') === 'dark';

    const makeStars = () => {
      // scale count with screen area: roughly 860 on a 1440x900 screen
      const count = Math.round(Math.min(1100, Math.max(400, (w * h) / 1500)));
      stars = Array.from({ length: count }, () => {
        const layer = Math.random() < 0.55 ? 0 : Math.random() < 0.7 ? 1 : 2;
        const L = LAYERS[layer];
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          layer,
          r: L.rMin + Math.random() * (L.rMax - L.rMin),
          a: L.aMin + Math.random() * (L.aMax - L.aMin),
          twinkle: Math.random() < 0.35,
          phase: Math.random() * Math.PI * 2,
          tSpeed: 0.6 + Math.random() * 1.4,
        };
      });
    };

    const scheduleShoot = (now) => { nextShootAt = now + 10000 + Math.random() * 10000; };

    const draw = (now) => {
      // cap dt so returning to a background tab doesn't jump the stars
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      const rgb = dark ? '226,232,255' : '124,58,237';
      ctx.fillStyle = `rgb(${rgb})`;

      for (const s of stars) {
        if (!reduceMotion) {
          s.y -= LAYERS[s.layer].speed * dt;
          if (s.y < -2) { s.y = h + 2; s.x = Math.random() * w; }
        }
        let a = s.a;
        if (s.twinkle && !reduceMotion) a *= 0.55 + 0.45 * Math.sin(t * s.tSpeed + s.phase);
        ctx.globalAlpha = Math.max(0.04, a);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reduceMotion) {
        if (!shooting && now >= nextShootAt) {
          const dir = Math.random() < 0.5 ? 1 : -1; // 1 = left-to-right
          const slope = Math.tan(0.35 + Math.random() * 0.25);
          shooting = {
            x: dir === 1 ? Math.random() * w * 0.5 : w * 0.5 + Math.random() * w * 0.5,
            y: Math.random() * h * 0.4,
            vx: dir * 520,
            vy: 520 * slope,
            life: 1,
          };
        }
        if (shooting) {
          const sh = shooting;
          sh.x += sh.vx * dt;
          sh.y += sh.vy * dt;
          sh.life -= dt * 1.1;
          if (sh.life <= 0 || sh.x < -50 || sh.x > w + 50 || sh.y > h + 50) {
            shooting = null;
            scheduleShoot(now);
          } else {
            const len = 0.16; // tail length, in seconds of travel
            const tx = sh.x - sh.vx * len;
            const ty = sh.y - sh.vy * len;
            const fade = Math.sin(Math.PI * sh.life); // ease in and out
            const grad = ctx.createLinearGradient(sh.x, sh.y, tx, ty);
            grad.addColorStop(0, `rgba(${rgb},${0.55 * fade})`);
            grad.addColorStop(1, `rgba(${rgb},0)`);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.2;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(sh.x, sh.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = (now) => { draw(now); raf = requestAnimationFrame(tick); };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nw = canvas.offsetWidth;
      // mobile address-bar show/hide only changes height; don't reshuffle stars for it
      const widthChanged = nw !== w;
      w = nw;
      h = canvas.offsetHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (widthChanged || !stars.length) makeStars();
      if (reduceMotion) draw(performance.now());
    };
    resize();

    const themeObserver = new MutationObserver(() => {
      dark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (reduceMotion) draw(performance.now());
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('resize', resize);

    if (!reduceMotion) {
      scheduleShoot(performance.now() - 6000); // first one a few seconds in
      raf = requestAnimationFrame(tick);
    }

    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
      themeObserver.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas className="starfield" ref={canvasRef} aria-hidden="true" />;
}

// ── POINTER FX ────────────────────────────────────────────────────────────────
// A fading trail of tiny stars behind the pointer, plus a burst of star dust
// on click. Lives on its own transparent layer above the content (it never
// intercepts clicks) so it stays visible over cards and images. Only animates
// while particles are alive; hover-capable fine pointers only, and off
// entirely with prefers-reduced-motion.

function drawStar(ctx, x, y, r) {
  // four-point sparkle
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function PointerFx() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const enabled =
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!enabled) return undefined;

    const ctx = canvas.getContext('2d');
    const DUST_COUNT = 16;
    const MAX_PARTICLES = 160;
    const TRAIL_INTERVAL_MS = 40;
    let w = 0;
    let h = 0;
    let particles = [];
    let raf = null;
    let lastTrailAt = 0;

    const push = (p) => {
      particles.push(p);
      if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
    };

    const draw = () => {
      raf = null;
      ctx.clearRect(0, 0, w, h);
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      ctx.fillStyle = dark ? 'rgb(226,232,255)' : 'rgb(124,58,237)';

      const next = [];
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= p.drag;
        p.vy *= p.drag;
        p.life -= p.decay;
        if (p.life <= 0) continue;
        ctx.globalAlpha = p.life * p.alpha;
        if (p.sparkle) {
          drawStar(ctx, p.x, p.y, p.size * (0.5 + 0.5 * p.life));
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
          ctx.fill();
        }
        next.push(p);
      }
      particles = next;
      ctx.globalAlpha = 1;

      if (particles.length) schedule();
    };

    const schedule = () => {
      if (raf === null) raf = requestAnimationFrame(draw);
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.offsetWidth;
      h = canvas.offsetHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      schedule();
    };
    resize();

    const onMove = (e) => {
      const now = performance.now();
      if (now - lastTrailAt < TRAIL_INTERVAL_MS) return;
      lastTrailAt = now;
      for (let i = 0; i < 2; i++) {
        const sparkle = Math.random() < 0.3;
        push({
          x: e.clientX + (Math.random() - 0.5) * 6,
          y: e.clientY + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 0.6,
          vy: (Math.random() - 0.5) * 0.6 + 0.15, // drift down a touch
          drag: 0.96,
          life: 1,
          decay: 0.035,
          alpha: 0.85,
          size: sparkle ? 3 + Math.random() * 2 : 1 + Math.random() * 1.2,
          sparkle,
        });
      }
      schedule();
    };
    const onClick = (e) => {
      for (let i = 0; i < DUST_COUNT; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.6 + Math.random() * 2.2;
        const sparkle = Math.random() < 0.25;
        push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 0.94,
          life: 1,
          decay: 0.025,
          alpha: 1,
          size: sparkle ? 3 + Math.random() * 2.5 : 1 + Math.random() * 1.6,
          sparkle,
        });
      }
      schedule();
    };

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('click', onClick, { passive: true });

    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('click', onClick);
    };
  }, []);

  return <canvas className="pointer-fx" ref={canvasRef} aria-hidden="true" />;
}

// ── MOTION LAYER ──────────────────────────────────────────────────────────────

function MotionLayer() {
  useEffect(() => {
    const navbar = document.querySelector('.navbar');
    const onScroll = () => {
      if (!navbar) return;
      navbar.classList.toggle('scrolled', window.scrollY > 20);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const blobs = document.querySelectorAll('.hero-blob');
    const onParallax = () => {
      const y = window.scrollY;
      blobs.forEach((b, i) => {
        const speed = 0.06 + i * 0.03;
        b.style.transform = b.style.transform.replace(/translateY\([^)]+\)/, '')
          + ` translateY(${y * speed}px)`;
      });
    };
    window.addEventListener('scroll', onParallax, { passive: true });

    const glows = document.querySelectorAll('.section-glow');
    const glowObserver = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) e.target.classList.add('visible');
        else e.target.classList.remove('visible');
      }),
      { threshold: 0.1 }
    );
    glows.forEach((g) => glowObserver.observe(g));

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', onParallax);
      glowObserver.disconnect();
    };
  }, []);

  return (
    <>
      <StarField />
      <PointerFx />
      <div className="dot-grid" aria-hidden="true" />
    </>
  );
}

// ── DATA ──────────────────────────────────────────────────────────────────────

const EXPERIENCE = [
  {
    role: 'Software Engineer',
    company: 'Heartland Community Network (Adtua)',
    location: 'Remote, USA',
    period: 'Sep 2026 - Present',
  },
  {
    role: 'Software Engineer',
    company: 'Cyberinfrastructure for Network Science Center (CNS)',
    location: 'Bloomington, IN',
    period: 'Jan 2025 - Jan 2026',
  },
  {
    role: 'Software Engineer',
    company: 'Tietoevry India Pvt. Ltd.',
    location: 'Pune, India',
    period: 'Jul 2022 - Jun 2024',
  },
];

const SKILL_CATEGORIES = [
  {
    name: 'Languages',
    color: 'var(--cyan)',
    grad: 'var(--grad-ct)',
    skills: ['TypeScript', 'JavaScript', 'Python', 'Java', 'SQL', 'Pydantic', 'Go', 'PHP'],
  },
  {
    name: 'Frontend',
    color: 'var(--primary)',
    grad: 'var(--grad-pc)',
    skills: ['React', 'Angular', 'Next.js', 'HTML5', 'CSS3', 'Tailwind CSS', 'RxJS', 'Storybook', 'Figma', 'WCAG'],
  },
  {
    name: 'Backend & APIs',
    color: 'var(--teal)',
    grad: 'var(--grad-tv)',
    skills: ['Node.js', 'Express.js', 'FastAPI', 'Spring Boot', 'REST APIs', 'API Integrations', 'OAuth 2.0', 'SSE', 'GraphQL', 'Flask', 'Django'],
  },
  {
    name: 'AI & Agents',
    color: 'var(--violet)',
    grad: 'var(--grad-cv)',
    skills: ['Applied AI', 'Generative AI', 'Claude', 'Gemini', 'OpenAI API', 'LangGraph', 'AI Agents', 'Multi-Agent Systems', 'Agent Orchestration', 'RAG', 'LLM Integration', 'Prompt Engineering', 'Tool/Function Calling', 'MCP', 'Structured Outputs', 'Human-in-the-Loop', 'LLM Evaluation', 'AI Guardrails'],
  },
  {
    name: 'Data',
    color: 'var(--coral)',
    grad: 'var(--grad-ac)',
    skills: ['PostgreSQL', 'Supabase', 'SQL Server', 'MySQL', 'MongoDB', 'Redis', 'Kafka', 'ChromaDB', 'Vector Databases', 'Embeddings', 'Semantic Search', 'Document Ingestion'],
  },
  {
    name: 'Cloud & DevOps',
    color: 'var(--amber)',
    grad: 'var(--grad-ac)',
    skills: ['AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'Terraform', 'GitHub Actions', 'Azure DevOps', 'CI/CD', 'Linux', 'Prometheus', 'Grafana'],
  },
  {
    name: 'Testing & Tooling',
    color: 'var(--green)',
    grad: 'var(--grad-gt)',
    skills: ['pytest', 'Jest', 'Vitest', 'Playwright', 'Supertest', 'Selenium', 'React Testing Library', 'Git', 'Cursor', 'GitHub Copilot'],
  },
];

// Strongest/most-used technologies — rendered as emphasized pills.
const CORE_SKILLS = new Set([
  'TypeScript', 'JavaScript', 'Python', 'React', 'Next.js', 'Angular',
  'Node.js', 'FastAPI', 'Spring Boot', 'AWS', 'Docker', 'PostgreSQL',
  'LLM Integration', 'RAG', 'LangGraph', 'Multi-Agent Systems', 'LLM Evaluation', 'Claude',
]);

const EDUCATION = [
  {
    school: 'Indiana University Bloomington',
    degree: 'M.S. in Computer Science',
    period: 'Aug 2024 - May 2026',
    gpa: '3.7 / 4.0',
    courses: ['Cloud Computing', 'Computer Networks', 'Software Engineering', 'Applied Algorithms', 'Applied Machine Learning'],
  },
  {
    school: 'University of Pune',
    degree: 'B.E. in Computer Engineering · Honors in Data Science & Machine Learning',
    period: 'May 2018 - May 2022',
    gpa: '3.8 / 4.0',
    courses: ['Data Structures', 'Algorithms', 'Database Systems', 'Operating Systems', 'Computer Networks', 'Artificial Intelligence', 'Machine Learning'],
  },
];

// ── BOOT LINES ────────────────────────────────────────────────────────────────

const BOOT_LINES = [
  { text: 'GAURI_MARKANDEY_SYS  v4.2.0', cls: 'bright' },
  { text: '─────────────────────────────', cls: '' },
  { text: 'Booting...', cls: '' },
  { text: '[OK] Python · TypeScript · React', cls: 'green' },
  { text: '[OK] FastAPI · Node.js · PostgreSQL', cls: 'green' },
  { text: '[OK] Docker · Kubernetes · CI/CD', cls: 'green' },
  { text: '', cls: '' },
  { text: '[MOD] multi-agent.ko', cls: 'purple' },
  { text: '[MOD] llm-evals.ko', cls: 'purple' },
  { text: '[MOD] rag-pipeline.ko', cls: 'purple' },
  { text: '', cls: '' },
  { text: '[OK] experience=3yrs scope=full-stack+ai', cls: 'green' },
  { text: '', cls: '' },
  { text: '$ exec portfolio --mode=impress', cls: 'bright' },
];

// ── BOOT SCREEN ───────────────────────────────────────────────────────────────

function BootScreen({ onComplete }) {
  const [lines, setLines] = useState([]);
  const [done, setDone] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    let i = 0;
    const interval = setInterval(() => {
      if (i >= BOOT_LINES.length) {
        clearInterval(interval);
        setTimeout(() => setFading(true), 400);
        setTimeout(() => { setDone(true); onComplete(); }, 1050);
        return;
      }
      setLines((prev) => [...prev, BOOT_LINES[i]]);
      i++;
    }, 55);
    return () => clearInterval(interval);
  }, [onComplete]);

  if (done) return null;

  return (
    <div className={`boot-screen${fading ? ' fade-out' : ''}`}>
      <div className="boot-inner">
        {lines.map((l, idx) => (
          <div key={idx} className={`boot-line ${l?.cls ?? ''}`}>{l?.text ?? ''}</div>
        ))}
        {!fading && <div className="boot-line"><span className="boot-cursor" /></div>}
      </div>
    </div>
  );
}

// ── THEME TOGGLE ──────────────────────────────────────────────────────────────

function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('theme') : null;
    const isDark = saved ? saved === 'dark' : false;
    setDark(isDark);
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  }, []);

  const toggle = () => {
    const next = !dark;
    setDark(next);
    const theme = next ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  };

  return (
    <button className="theme-toggle" onClick={toggle} aria-label="Toggle theme">
      {dark ? '☀' : '☾'}
    </button>
  );
}

// ── NAVBAR ────────────────────────────────────────────────────────────────────

function Navbar({ mode, updateMode }) {
  return (
    <nav className="navbar">
      <div className="nav-logo" style={{
        fontFamily: 'var(--display)',
        fontSize: 18,
        fontWeight: 800,
        letterSpacing: '-0.02em',
        filter: 'drop-shadow(0 0 8px rgba(139,92,246,0.4))',
      }}>GM</div>
      <ul className="nav-links">
        <li><a href="#experience">Experience</a></li>
        <li><a href="#projects">Projects</a></li>
        <li><a href="#skills">Skills</a></li>
        <li><a href="#education">Education</a></li>
        <li><a href="#contact">Contact</a></li>
      </ul>
      <div className="nav-right">
        <a href="https://linkedin.com/in/gaurimarkandey" target="_blank" rel="noopener noreferrer" className="nav-icon-link" aria-label="LinkedIn" title="LinkedIn">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.38-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.07 2.07 0 1 1 0-4.13 2.07 2.07 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45z"/></svg>
        </a>
        <a href="https://github.com/gauri2029" target="_blank" rel="noopener noreferrer" className="nav-icon-link" aria-label="GitHub" title="GitHub">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.58 2 12.19c0 4.49 2.87 8.3 6.84 9.65.5.1.68-.22.68-.49 0-.24-.01-1.04-.01-1.88-2.78.6-3.37-1.21-3.37-1.21-.45-1.18-1.11-1.49-1.11-1.49-.9-.63.07-.62.07-.62 1 .07 1.53 1.04 1.53 1.04.89 1.55 2.34 1.1 2.91.84.09-.66.35-1.1.63-1.36-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.31.1-2.73 0 0 .84-.27 2.75 1.05a9.3 9.3 0 0 1 2.5-.35c.85 0 1.71.12 2.5.35 1.91-1.32 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.79-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.6.69.49A10.2 10.2 0 0 0 22 12.19C22 6.58 17.52 2 12 2z"/></svg>
        </a>
        <ModeSwitcher mode={mode} updateMode={updateMode} />
        <ThemeToggle />
      </div>
    </nav>
  );
}

// ── HERO ──────────────────────────────────────────────────────────────────────

function Hero() {
  return (
    <section className="hero">
      <div className="hero-blob hero-blob-1" />
      <div className="hero-blob hero-blob-2" />
      <div className="hero-blob hero-blob-3" />

      <div className="hero-inner">
        <div className="hero-layout">
          {/* LEFT — text content */}
          <div className="hero-text">
            <h1 className="hero-name">
              Gauri
              <span className="hero-name-grad">Markandey</span>
            </h1>

            <p className="hero-tagline">
              <strong>Software Engineer</strong> with{" "}
              <strong>3 years of experience</strong> building production
              full-stack applications with Python, TypeScript, React, and
              PostgreSQL. I work on customer-facing engineering, multi-agent
              workflows, RAG, LLM evaluation, and human-in-the-loop automation.
            </p>

            <div className="hero-cta">
              <a href="#contact" className="btn btn-primary">
                Get in Touch
              </a>
              <a
                href="https://linkedin.com/in/gaurimarkandey"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost"
              >
                LinkedIn ↗
              </a>
              <a
                href="https://github.com/gauri2029"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost"
              >
                GitHub ↗
              </a>
            </div>
          </div>

          {/* RIGHT — avatar */}
          <div className="hero-avatar-wrap">
            <div className="hero-avatar-glow" />
            <div className="hero-avatar-ring" />
            <div className="hero-avatar-orbit" aria-hidden="true">
              <span className="hero-avatar-orbit-dot dot-a" />
              <span className="hero-avatar-orbit-dot dot-b" />
            </div>
            <div className="hero-badge hero-badge-tl">Python</div>
            <div className="hero-badge hero-badge-tr">LangGraph</div>
            <div className="hero-badge hero-badge-bl">React</div>
            <div className="hero-badge hero-badge-br">PostgreSQL</div>
            <img
              src="/avatar.png"
              alt="Gauri Markandey - software engineer"
              className="hero-avatar-img"
            />
          </div>
        </div>
      </div>
    </section>
  );
}


// ── EXPERIENCE CARD ───────────────────────────────────────────────────────────

function ExperienceCard({ exp }) {
  return (
    <div className="exp-card timeline-card glass-card static">
      <div className="exp-header">
        <div>
          <div className="exp-role">{exp.role}</div>
          <div className="exp-company">{exp.company}</div>
          <div className="exp-meta">
            <span>{exp.period}</span>
            <span>{exp.location}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── PROJECT CARD ──────────────────────────────────────────────────────────────

function ProjectCard({ proj, reverse }) {
  const [open, setOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const imgRef = useRef(null);
  const tilt = useTilt();
  const bodyId = `project-body-${proj.num}`;
  const hasCaseStudy = Boolean(proj.caseStudySlug);
  // Case-study projects link out via `proj.links.github`; everything else
  // keeps the single legacy `proj.link` field untouched.
  const externalLink = proj.links?.github || proj.link;

  // `error` doesn't bubble, and this is server-rendered — assigning `src`
  // directly in JSX risks the browser failing the fetch before React
  // finishes hydrating and attaches the listener. Attach the listener via
  // ref first, then assign `src` imperatively, so the fetch can't resolve
  // before we're already watching for it.
  useEffect(() => {
    const el = imgRef.current;
    if (!el || !proj.image) return undefined;
    const onError = () => setImgError(true);
    el.addEventListener('error', onError);
    el.src = proj.image;
    return () => el.removeEventListener('error', onError);
  }, [proj.image]);

  const media = !imgError && (
    <img ref={imgRef} alt={`${proj.name} preview`} />
  );

  return (
    <div
      className={`project-card-h glass-card tilt-card accent-${proj.accent}${reverse ? ' reverse' : ''}${open ? ' open' : ''}`}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
    >
      <div className="project-card-image">
        {hasCaseStudy ? (
          <Link href={`/projects/${proj.caseStudySlug}`} aria-label={`Open ${proj.name} case study`}>
            {media}
          </Link>
        ) : media}
        <div className="project-num">// {proj.num}</div>
      </div>

      <div className="project-card-content">
        <div className="project-top-row">
          <div className="project-name">
            {hasCaseStudy ? (
              <Link href={`/projects/${proj.caseStudySlug}`}>{proj.name}</Link>
            ) : proj.name}
          </div>
          {externalLink && (
            <a href={externalLink} target="_blank" rel="noopener noreferrer" className="project-link-icon" title="View on GitHub">
              ↗
            </a>
          )}
        </div>
        <div className="project-desc">{proj.desc}</div>
        <div className="project-metrics">
          {proj.metrics.map((m) => (
            <div key={m.label} className="metric-box">
              <div className="metric-val">{m.val}</div>
              <div className="metric-label">{m.label}</div>
            </div>
          ))}
        </div>

        {hasCaseStudy ? (
          <Link href={`/projects/${proj.caseStudySlug}`} className="project-expand-btn">
            <span>Open case study</span>
            <span aria-hidden="true">→</span>
          </Link>
        ) : (
          <>
            <button type="button" className="project-expand-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={bodyId}>
              <span>{open ? 'Collapse' : 'See details'}</span>
              <span aria-hidden="true" style={{ display: 'inline-block', transition: 'transform 0.25s', transform: open ? 'rotate(45deg)' : 'none' }}>+</span>
            </button>

            <div className="project-body-wrap" id={bodyId}>
              <div className="project-body-inner">
                <div className="project-body">
                  <div className="project-section-title">Problem</div>
                  <p>{proj.problem}</p>
                  <div className="project-section-title">Approach</div>
                  <p>{proj.approach}</p>
                  <div className="project-section-title">Impact</div>
                  <p>{proj.impact}</p>
                  <div className="project-section-title" style={{ marginTop: 16 }}>Stack</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                    {proj.stack.map((t) => <span key={t} className="tag cyan">{t}</span>)}
                  </div>
                  {proj.period && (
                    <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text3)', fontFamily: 'var(--mono)' }}>{proj.period}</div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── EDUCATION CARD ────────────────────────────────────────────────────────────

function EducationCard({ edu }) {
  return (
    <div className="edu-card timeline-card glass-card">
      <div className="edu-card-accent" />
      <div className="edu-school">{edu.school}</div>
      <div className="edu-degree">{edu.degree}</div>
      <div className="edu-meta">
        <span>{edu.period}</span>
        {edu.gpa && <span>GPA: {edu.gpa}</span>}
      </div>
      {edu.courses.length > 0 && (
        <>
          <div className="edu-courses-label">Coursework</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {edu.courses.map((c) => <span key={c} className="tag">{c}</span>)}
          </div>
        </>
      )}
    </div>
  );
}

// ── SKILL CARD ─────────────────────────────────────────────────────────────────

function SkillCard({ cat }) {
  const tilt = useTilt();
  return (
    <div
      className="skill-card glass-card tilt-card"
      style={{ '--cat-color': cat.color, '--cat-grad': cat.grad }}
      onMouseMove={tilt.onMouseMove}
      onMouseLeave={tilt.onMouseLeave}
    >
      <div className="skill-card-accent" />
      <div className="skill-card-header">
        <span className="skill-card-dot" aria-hidden="true" />
        <h3 className="skill-card-title">{cat.name}</h3>
      </div>
      <div className="skill-pills">
        {cat.skills.map((skill, j) => (
          <span
            key={skill}
            className={`tag skill-pill${CORE_SKILLS.has(skill) ? ' skill-pill-core' : ''}`}
            style={{ transitionDelay: `${0.05 + j * 0.035}s` }}
          >
            {skill}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── FADE UP HOOK ──────────────────────────────────────────────────────────────

function useFadeUp() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('.fade-up, .slide-left, .slide-right'));
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add('visible'); }),
      { threshold: 0.07, rootMargin: '0px 0px -5% 0px' }
    );
    els.forEach((el) => observer.observe(el));

    // Redundant safety net, in case the observer misbehaves: on scroll/resize
    // (rAF-throttled), reveal anything that's actually near the viewport.
    // This deliberately does NOT reveal things that are still far below the
    // fold — a blanket timer that reveals everything a couple seconds after
    // mount defeats the entire point of a scroll-triggered animation, since
    // most visitors haven't scrolled that far yet.
    let ticking = false;
    const revealNearViewport = () => {
      ticking = false;
      const vh = window.innerHeight;
      els.forEach((el) => {
        if (el.classList.contains('visible')) return;
        const r = el.getBoundingClientRect();
        if (r.top < vh * 1.15 && r.bottom > -vh * 0.15) el.classList.add('visible');
      });
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(revealNearViewport);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    revealNearViewport();

    // True last resort — only matters if both the observer and the scroll
    // listener above have failed (e.g. very old browser), so it's set long
    // enough that it won't spoil the reveal for anyone actually scrolling
    // at a normal pace.
    const hardFallback = setTimeout(() => {
      els.forEach((el) => el.classList.add('visible'));
    }, 15000);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      clearTimeout(hardFallback);
    };
  }, []);
}

// ── PAGE ──────────────────────────────────────────────────────────────────────

export default function Page() {
  const [booted, setBooted] = useState(false);
  const [flash, setFlash] = useState(false);
  const { mode, updateMode } = useWorldMode();

  const handleModeChange = useCallback((m) => {
    updateMode(m);
    setFlash(true);
    setTimeout(() => setFlash(false), 400);
  }, [updateMode]);

  const handleBootComplete = useCallback(() => setBooted(true), []);

  useFadeUp();

  return (
    <>
      <BootScreen onComplete={handleBootComplete} />

      <div className={booted ? 'is-booted' : ''} style={{ opacity: booted ? 1 : 0, transition: 'opacity 0.4s ease' }}>

        <div className={`mode-flash${flash ? ' active' : ''}`} aria-hidden="true" />

        <MotionLayer />
        <Navbar mode={mode} updateMode={handleModeChange} />
        <main>
          <Hero />

          {/* EXPERIENCE */}
          <section id="experience" className="section" style={{ position: 'relative' }}>
            <div className="section-glow section-glow-purple" />
            <div className="section-label fade-up">01</div>
            <h2 className="section-title slide-left">Work Experience</h2>
            <div className="timeline" style={{ paddingLeft: 4 }}>
              {EXPERIENCE.map((exp, i) => (
                <div key={exp.company} className={i % 2 === 0 ? 'slide-left' : 'slide-right'} style={{ transitionDelay: `${i * 0.18}s` }}>
                  <ExperienceCard exp={exp} />
                </div>
              ))}
            </div>
          </section>

          {/* PROJECTS */}
          <section id="projects" className="section" style={{ position: 'relative' }}>
            <div className="section-glow section-glow-cyan" />
            <div className="section-label fade-up">02</div>
            <h2 className="section-title slide-left">Projects</h2>
            <div className="projects-list">
              {PROJECTS.map((p, i) => (
                <div key={p.num} className={i % 2 === 0 ? 'slide-left' : 'slide-right'} style={{ transitionDelay: `${i * 0.16}s` }}>
                  <ProjectCard proj={p} reverse={i % 2 === 1} />
                </div>
              ))}
            </div>

            <div className="fade-up" style={{ display: 'flex', justifyContent: 'center', marginTop: 40 }}>
              <a
                href="https://github.com/gauri2029"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost"
              >
                More projects on GitHub ↗
              </a>
            </div>
          </section>

          {/* SKILLS */}
          <section id="skills" className="section" style={{ position: 'relative' }}>
            <div className="section-glow section-glow-teal" />
            <div className="section-label fade-up">03</div>
            <h2 className="section-title slide-left">Skills</h2>
            <p className="skills-intro fade-up">
              Languages, frameworks, and tools I reach for most - core strengths stand out.
            </p>
            <div className="skills-grid">
              {SKILL_CATEGORIES.map((cat, i) => (
                <div key={cat.name} className="fade-up" style={{ transitionDelay: `${i * 0.1}s` }}>
                  <SkillCard cat={cat} />
                </div>
              ))}
            </div>
          </section>

          {/* EDUCATION */}
          <section id="education" className="section">
            <div className="section-label fade-up">04</div>
            <h2 className="section-title slide-left">Education</h2>
            <div className="timeline" style={{ paddingLeft: 4 }}>
              {EDUCATION.map((e, i) => (
                <div key={e.school} className={i % 2 === 0 ? 'slide-left' : 'slide-right'} style={{ transitionDelay: `${i * 0.18}s` }}>
                  <EducationCard edu={e} />
                </div>
              ))}
            </div>
          </section>

          {/* CONTACT */}
          <section id="contact">
            <div className="contact-section">
              <h2 className="contact-title fade-up">Let's connect</h2>
              <div className="contact-links fade-up">
                <a href="mailto:gauri2029@gmail.com" className="contact-link">✉ gauri2029@gmail.com</a>
              </div>
            </div>
          </section>
        </main>

        <footer>
          <span style={{ fontWeight: 600 }}>Gauri Markandey</span>
          <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--text3)' }}>
            © 2026 · Built with Next.js & Tailwind CSS
          </span>
        </footer>
      </div>
    </>
  );
}
