import { useEffect, useRef, useState } from "react";
import "./index.css";
import { experience, hero, projects, services, workWithMe } from "./content";
import { sceneStateFor, sectionFromHash, type Section } from "./routing";
import { SceneCanvas } from "./SceneCanvas";
import { setStill } from "./scene/still";
import { detectTier, readTierEnv, TIER_CONFIG, type Tier } from "./scene/tier";

const TIERS = ["high", "low", "still", "none"];

function readParticles(): boolean {
  try {
    return localStorage.getItem("particles") !== "off";
  } catch {
    return true;
  }
}

function writeParticles(on: boolean) {
  try {
    localStorage.setItem("particles", on ? "on" : "off");
  } catch {}
}

const forcedTier = (): Tier | null => {
  const o = new URLSearchParams(location.search).get("tier");
  return o && TIERS.includes(o) ? (o as Tier) : null;
};

const PANELS: { id: Exclude<Section, "home">; label: string }[] = [
  { id: "services", label: "SERVICES" },
  { id: "portfolio", label: "PORTFOLIO" },
  { id: "clients", label: "CLIENTS" },
];

function Panel({ id, title, tier, children }: { id: string; title: string; tier: Tier; children: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    heading.current?.focus();
    return () => {
      if (prev?.isConnected) prev.focus();
    };
  }, []);
  const delay = tier === "none" ? 0 : TIER_CONFIG[tier].transitionMs;
  return (
    <section
      role="dialog"
      aria-label={title}
      className="panel"
      id={id}
      style={{ "--delay": `${delay}ms` } as React.CSSProperties}
    >
      <button type="button" className="close" aria-label="Close" onClick={() => (location.hash = "")}>
        ×
      </button>
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export function App() {
  const [section, setSection] = useState<Section>(() => sectionFromHash(location.hash));
  const [particles, setParticles] = useState(readParticles);
  const [forced] = useState(() => forcedTier() !== null);
  const [tier, setTier] = useState<Tier>(() => forcedTier() ?? detectTier(readTierEnv()));
  const state = sceneStateFor(section);

  useEffect(() => {
    const onHash = () => setSection(sectionFromHash(location.hash));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && sectionFromHash(location.hash) !== "home") location.hash = "";
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    const d = document.documentElement.dataset;
    d.sceneState = state;
    d.sceneTier = tier;
    d.particles = particles ? "on" : "off";
  }, [state, tier, particles]);

  useEffect(() => {
    if (tier !== "none") return;
    setStill(true);
    return () => setStill(false);
  }, [tier]);

  const toggle = () => {
    if (tier === "none") return;
    const next = !particles;
    writeParticles(next);
    setParticles(next);
  };

  return (
    <>
      <SceneCanvas tier={tier} forced={forced} state={state} particles={particles} onDowngrade={setTier} />
      <header className="top">
        <a className="logo" href="#" aria-label="Home">
          S·
        </a>
        <nav aria-label="Main">
          {PANELS.map((p) => (
            <a key={p.id} href={`#${p.id}`} aria-current={section === p.id ? "page" : undefined}>
              {p.label}
            </a>
          ))}
          <button
            type="button"
            className="toggle"
            aria-pressed={tier !== "none" && particles}
            aria-disabled={tier === "none" || undefined}
            title={tier === "none" ? "Needs WebGL" : undefined}
            onClick={toggle}
          >
            Particles
          </button>
        </nav>
      </header>

      <main>
        {section === "home" && (
          <section className="hero">
            <h1>{hero.headline}</h1>
            <p>{hero.pitch}</p>
            <a className="cta" href={hero.cta.href}>
              {hero.cta.label}
            </a>
          </section>
        )}

        {section === "services" && (
          <Panel id="services" title="Services" tier={tier}>
            <div className="grid">
              {services.map((s) => (
                <article key={s.title} className="card">
                  <h3>{s.title}</h3>
                  <p>{s.description}</p>
                  <p className="muted">{s.price}</p>
                </article>
              ))}
            </div>
          </Panel>
        )}

        {section === "portfolio" && (
          <Panel id="portfolio" title="Portfolio" tier={tier}>
            <div className="grid">
              {projects.map((p) => (
                <article key={p.name} className="card">
                  <h3>{p.name}</h3>
                  <dl>
                    <dt>Problem</dt>
                    <dd>{p.problem}</dd>
                    <dt>Solution</dt>
                    <dd>{p.solution}</dd>
                    <dt>Result</dt>
                    <dd>{p.result}</dd>
                    <dt>My role</dt>
                    <dd>{p.myRole}</dd>
                  </dl>
                  <p className="muted">{p.credit}</p>
                  <p className="tech">{p.tech.join(" · ")}</p>
                  <p className="muted">
                    Repo: {p.repoUrl.startsWith("TODO") ? p.repoUrl : <a href={p.repoUrl}>{p.repoUrl}</a>}
                  </p>
                </article>
              ))}
            </div>
          </Panel>
        )}

        {section === "clients" && (
          <Panel id="clients" title="Clients" tier={tier}>
            <h3>Experience</h3>
            <ul className="list">
              {experience.map((e) => (
                <li key={e.title}>
                  <strong>{e.title}</strong>
                  <span className="muted">{e.detail}</span>
                </li>
              ))}
            </ul>
            <h3>Work with me</h3>
            <ol className="list">
              {workWithMe.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <ul className="list">
              {workWithMe.contacts.map((c) => (
                <li key={c.label}>
                  <strong>{c.label}</strong>
                  <a className="muted" href={c.href}>
                    {c.value}
                  </a>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </main>
    </>
  );
}

export default App;
