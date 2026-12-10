"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ExhibitEntry, ExhibitEssay, ExhibitRest } from "../exhibit/types";
import BuildPurduePlate from "../exhibit/plates/BuildPurduePlate";
import McpPlate from "../exhibit/plates/McpPlate";
import MemoriesPlate from "../exhibit/plates/MemoriesPlate";
import ParmPlate from "../exhibit/plates/ParmPlate";
import PeratonPlate from "../exhibit/plates/PeratonPlate";
import QkdPlate from "../exhibit/plates/QkdPlate";
import SamsungPlate from "../exhibit/plates/SamsungPlate";
import RepplePlate from "../exhibit/plates/RepplePlate";
import RouterPlate from "../exhibit/plates/RouterPlate";
import TaviPlate from "../exhibit/plates/TaviPlate";
import Keys from "../sound/Keys";
import { usePlayer } from "../player/Player";
import Photos from "./Photos";
import Opening from "./Opening";
import Go from "./Go";
import { SharedTitle, titleName } from "../PageTransition";

// How many essays the Writing section shows before "All".
const WRITING_SHOWN = 5;

// Whether the older essays are open, kept in sessionStorage for the visit.
const writingOpen = (() => {
  const key = "mo-writing-all";
  const subs = new Set<() => void>();
  let open = false; // used when storage is blocked
  return {
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    get() {
      try {
        return sessionStorage.getItem(key) === "1";
      } catch {
        return open;
      }
    },
    set(next: boolean) {
      open = next;
      try {
        if (next) sessionStorage.setItem(key, "1");
        else sessionStorage.removeItem(key);
      } catch {}
      subs.forEach((fn) => fn());
    },
  };
})();
import Interests from "./Interests";
import st from "../studio/studio.module.css";
import snd from "../sound/sound.module.css";
import s from "./monolith.module.css";

function plateFor(e: ExhibitEntry): ReactNode {
  switch (e.plate) {
    case "router":
      return <RouterPlate />;
    case "parm":
      return <ParmPlate />;
    case "tavi":
      return <TaviPlate />;
    case "mcp":
      return <McpPlate />;
    case "memories":
      return <MemoriesPlate />;
    case "qkd":
      return <QkdPlate />;
    case "samsung":
      return <SamsungPlate />;
    case "repple":
      return <RepplePlate screens={e.visuals} />;
    case "buildpurdue":
      return <BuildPurduePlate photos={e.visuals} />;
    case "peraton":
      return <PeratonPlate />;
  }
}

const split = (t: string) => (t.includes(":") ? [t.slice(0, t.indexOf(":")), t.slice(t.indexOf(":") + 1).trim()] : [t, ""]);

// A work item's drawing, running only while it is on (or near) the screen.
function LivePlate({ entry }: { entry: ExhibitEntry }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className={s.workPlate}>
      {near ? <div className={`${st.screen} ${st.screenIn}`}>{plateFor(entry)}</div> : <div className={s.platePlaceholder} />}
    </div>
  );
}

// Set once the home page has been shown in this tab. Coming back to it (from an
// essay or a note) then shows everything at once instead of revealing it again,
// so the title travelling home lands on a row that is already there.
let shownBefore = false;

const rowId = (id: string) => `work-${id.replace(/[^a-z0-9]+/gi, "-")}`;

export default function Monolith({
  interests,
  name,
  tagline,
  links,
  work,
  essays,
  rest,
}: {
  interests: Record<string, string[]>;
  name: string;
  tagline: { text: string; source: string; href: string };
  links: { label: string; href: string }[];
  work: ExhibitEntry[];
  essays: ExhibitEssay[];
  rest: ExhibitRest[];
}) {
  // Back from a work item's page: bring that item into view again.
  useEffect(() => {
    try {
      const id = sessionStorage.getItem("mo-return");
      sessionStorage.removeItem("mo-return");
      if (id) document.getElementById(rowId(id))?.scrollIntoView({ block: "start", behavior: "instant" as ScrollBehavior });
    } catch {}
  }, []);
  // Writing shows the newest few; the rest open in place. Remembered for the
  // visit, so coming back from an older essay finds the list still open.
  const allWriting = useSyncExternalStore(writingOpen.subscribe, writingOpen.get, () => false);
  const toggleWriting = () => writingOpen.set(!allWriting);
  const [encore, setEncore] = useState(false);
  const player = usePlayer();
  const [again] = useState(() => shownBefore);
  useEffect(() => {
    shownBefore = true;
  }, []);

  // Reveal-on-arrival for the calmer sections.
  useEffect(() => {
    if (again) return;
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target as HTMLElement).setAttribute("data-shown", "true")),
      { rootMargin: "0px 0px -12% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [again]);

  return (
    <main data-home className={`${st.root} ${encore ? snd.encore : ""} ${again ? s.instant : ""}`}>
      <header className={s.bar}>
        <h1 className={s.barName}>{name}</h1>
        <nav className={s.barLinks} aria-label="Elsewhere">
          {links.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
      </header>
      <Opening tagline={tagline} />

      <section id="writing" className={s.writing} aria-labelledby="mo-writing">
        <h2 id="mo-writing" data-seclabel>
          Writing
        </h2>
        <ol className={s.essays}>
          {essays.map((e, i) => {
            const [title] = split(e.title);
            const link = (
              <Go href={e.href} from="#writing" className={s.essay}>
                <span>
                  <SharedTitle name={titleName(`essay:${e.slug}`)}><span className={s.essayTitle}>{title}</span></SharedTitle>
                </span>
                <span className={`${st.mono} ${s.essayMeta}`}>
                  {e.dateLabel} · {e.readingMinutes} min
                </span>
              </Go>
            );
            return i < WRITING_SHOWN ? (
              <li key={e.slug} data-reveal data-shown={again ? "true" : undefined} style={again ? undefined : { transitionDelay: `${i * 90}ms` }}>
                {link}
              </li>
            ) : (
              <li key={e.slug} className={s.essayMore} hidden={!allWriting}>
                {link}
              </li>
            );
          })}
        </ol>
        {essays.length > WRITING_SHOWN && (
          <button type="button" className={`${st.mono} ${s.writingToggle}`} aria-expanded={allWriting} onClick={toggleWriting}>
            {allWriting ? "Less" : "More"}
          </button>
        )}
      </section>

      <div className={s.afterRail}>
      <Interests sections={interests} />

      <section id="work" className={s.work} aria-labelledby="mo-work">
        <h2 id="mo-work" data-seclabel>
          Work
        </h2>
        <ol className={s.workRows}>
          {work.map((w, i) => (
            <li key={w.id} id={rowId(w.id)} className={s.workRow} data-side={i % 2 ? "right" : "left"}>
              <div className={s.workText}>
                <h3 className={s.workTitle}>
                  <SharedTitle name={titleName(w.id)}><span>{w.title}</span></SharedTitle>
                </h3>
                <span className={`${st.mono} ${s.workMeta}`}>{w.meta}</span>
                <p className={s.workLine}>{w.line}</p>
                <span className={s.workLinks}>
                  {w.href ? (
                    <Go href={w.href} from="#work" className={`${st.mono} ${s.workMore}`} onClick={() => { try { sessionStorage.setItem("mo-return", w.id); } catch {} }}>
                      More →
                    </Go>
                  ) : null}
                  {w.also ? (
                    <a href={w.also.href} className={`${st.mono} ${s.workMore}`} target="_blank" rel="noopener noreferrer">
                      {w.also.label} ↗
                    </a>
                  ) : null}
                </span>
              </div>
              <LivePlate entry={w} />
            </li>
          ))}
        </ol>
      </section>

      <section id="also" className={`${st.rest} ${s.restSec}`} aria-labelledby="mo-rest">
        <h2 id="mo-rest" data-seclabel>
          Also
        </h2>
        <ul className={st.restList}>
          {rest.map((r) => (
            <li key={r.id}>
              {r.href ? (
                <Go href={r.href} from="#also">
                  <SharedTitle name={titleName(r.id)}><span className={st.restTitle}>{r.title}</span></SharedTitle>
                  <span className={st.mono}>{r.meta}</span>
                </Go>
              ) : (
                <span className={st.restStatic}>
                  <span className={st.restTitle}>{r.title}</span>
                  <span className={st.mono}>{r.meta}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <Photos />

      </div>

      <footer className={`${st.foot} ${s.gutter} ${s.footer}`}>
        <nav className={s.socials} aria-label="Elsewhere">
          {links.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
        <Keys
          enabled
          onUnlock={() => {
            setEncore(true);
            player.control.playFrom(0);
          }}
        />
      </footer>
      {encore ? <div className={snd.encoreNote}>Encore · Arabesque No. 1 unlocked</div> : null}
    </main>
  );
}
