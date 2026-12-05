"use client";

// The music, under the tagline: a play button, the piece, and its waveform
// drawn small. Playing it brings the waveform in on the left edge (the rail),
// which then carries the music across the site.
import { useMemo } from "react";
import { usePlayer } from "../player/Player";
import { RECORDINGS } from "../sound/recitalPeaks";
import s from "./overture.module.css";

const FIRST = Math.max(0, RECORDINGS.findIndex((r) => r.id === "sevilla-2022"));
const BARS = 96;

function downsample(peaks: [number, number][], n: number) {
  const per = peaks.length / n;
  const raw = Array.from({ length: n }, (_, i) => {
    let m = 0;
    for (let j = Math.floor(i * per); j < Math.floor((i + 1) * per); j++) m = Math.max(m, peaks[j][1]);
    return m;
  });
  // stretch the range so the piece's shape reads at this small size
  const lo = Math.min(...raw);
  const hi = Math.max(...raw) || 1;
  return raw.map((v) => Math.pow((v - lo) / (hi - lo || 1), 1.4));
}

export default function Overture() {
  const { which, time, playing, started, control } = usePlayer();
  // Back on the home page mid-piece: show whatever is playing.
  const i = started ? which : FIRST;
  const r = RECORDINGS[i];
  const composer = r.composer?.split(" · ")[0] ?? "";
  const bars = useMemo(() => downsample(r.peaks, BARS), [r]);
  const progress = started ? time / r.duration : 0;

  const seek = (sec: number) => (started ? control.playFrom(sec) : control.select(FIRST, sec));

  return (
    <div className={s.overture} data-playing={playing}>
      <button
        type="button"
        className={s.play}
        onClick={() => (started ? control.toggle() : control.select(FIRST, 0))}
        aria-label={playing ? `Pause ${r.title}` : `Play ${r.title} by ${composer}`}
      >
        <svg viewBox="0 0 12 12" aria-hidden>
          {playing ? <path d="M4 3v6M8 3v6" /> : <path d="M4 2.5 L9.5 6 L4 9.5 Z" />}
        </svg>
      </button>
      <div className={s.body}>
        <div className={s.head}>
          <span className={s.piece}>{r.title}</span>
          <span className={s.composer}>{composer}</span>
        </div>
        <div
          className={s.wave}
          role="slider"
          tabIndex={0}
          aria-label={`Seek in ${r.title}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(r.duration)}
          aria-valuenow={Math.round(started ? time : 0)}
          onClick={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - b.left) / b.width) * r.duration);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seek((started ? time : 0) + 5);
            if (e.key === "ArrowLeft") seek((started ? time : 0) - 5);
          }}
        >
          {bars.map((v, k) => (
            <span key={k} className={k / BARS < progress ? s.on : undefined} style={{ height: `${Math.max(8, v * 100)}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
