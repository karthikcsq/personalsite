"use client";

// Tavi: boards it drew live in meetings (from usetavi.dev). Each one is drawn
// in from left to right as if during the conversation; the architecture board
// is then corrected in place (Redis becomes SQS) before the next board starts.
import { useId } from "react";
import Plate from "../Plate";
import { HUES, ease, roundRectPath, seg } from "../engrave";

const ACCENT = HUES.tavi;

const DIR = "/media/shared/tavi";
type Board = { src: string; w: number; h: number; correction?: boolean };
const BOARDS: Board[] = [
  { src: `${DIR}/correct-1.webp`, w: 1400, h: 795 },
  { src: `${DIR}/correct-2.webp`, w: 1400, h: 795, correction: true },
  { src: `${DIR}/decision.webp`, w: 1400, h: 752 },
  { src: `${DIR}/table.webp`, w: 1400, h: 801 },
  { src: `${DIR}/timeline.webp`, w: 1400, h: 441 },
];

const STEP = 3.8;
const DRAW = 1.3;
const OUT = 0.4;
const LOOP = STEP * BOARDS.length;
const BOX = { x: 70, y: 40, w: 820, h: 460 };
// Where "Event queue (Redis)" sits on the architecture board, as a fraction of it.
const FIX = { x: 0.262, y: 0.59, w: 0.185, h: 0.08 };

function fit(b: Board) {
  const s = Math.min(BOX.w / b.w, BOX.h / b.h);
  const w = b.w * s;
  const h = b.h * s;
  return { x: BOX.x + (BOX.w - w) / 2, y: BOX.y + (BOX.h - h) / 2, w, h };
}

export default function TaviPlate() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <Plate
      loop={LOOP}
      still={STEP - 1}
      label="Boards Tavi drew live in meetings: an architecture diagram corrected mid-meeting from Redis to SQS, an onboarding decision, a pricing comparison table and a launch timeline."
    >
      {(t) => {
        const i = Math.min(BOARDS.length - 1, Math.floor(t / STEP));
        const local = t - i * STEP;
        const b = BOARDS[i];
        const r = fit(b);
        const out = 1 - seg(local, STEP - OUT, STEP);
        // A correction changes the board in place; every other board is drawn in.
        const drawn = b.correction ? 1 : ease(seg(local, 0, DRAW));
        const swap = b.correction ? ease(seg(local, 0.3, 1.1)) : 1;
        const prev = b.correction ? fit(BOARDS[i - 1]) : null;
        const mark = b.correction ? Math.min(seg(local, 0.1, 0.5), 1 - seg(local, 1.8, 2.4)) : 0;
        const edge = r.x + r.w * drawn;
        return (
          <g opacity={out.toFixed(3)}>
            <defs>
              <clipPath id={`${uid}-draw`}>
                <rect x={r.x - 2} y={r.y - 2} width={Math.max(0, edge - r.x + 2).toFixed(1)} height={r.h + 4} />
              </clipPath>
            </defs>
            {prev ? <image href={BOARDS[i - 1].src} x={prev.x} y={prev.y} width={prev.w} height={prev.h} opacity={(1 - swap).toFixed(3)} /> : null}
            <g clipPath={`url(#${uid}-draw)`}>
              <image href={b.src} x={r.x} y={r.y} width={r.w} height={r.h} opacity={swap.toFixed(3)} />
            </g>
            {drawn > 0 && drawn < 1 ? <path d={`M${edge.toFixed(1)} ${r.y + 6}V${r.y + r.h - 6}`} stroke={ACCENT} strokeWidth={1.6} strokeLinecap="round" /> : null}
            {mark > 0 ? (
              <path
                d={roundRectPath(r.x + r.w * FIX.x - 6, r.y + r.h * FIX.y - 5, r.w * FIX.w + 12, r.h * FIX.h + 10, 8)}
                fill="none"
                stroke={ACCENT}
                strokeWidth={2}
                opacity={mark.toFixed(3)}
              />
            ) : null}
          </g>
        );
      }}
    </Plate>
  );
}
