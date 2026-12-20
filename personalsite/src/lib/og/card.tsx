import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

const NAME = "Karthik Thyagarajan";
const assets = join(process.cwd(), "src/lib/og");

type CardInput = {
  title: string;
  kicker?: string;
  byline?: string;
};

export async function renderArticleCard({ title, kicker, byline = NAME }: CardInput) {
  const [display, mono, artwork] = await Promise.all([
    readFile(join(assets, "Literata.ttf")),
    readFile(join(assets, "IBMPlexMono.ttf")),
    readFile(join(assets, "ridges.jpg")),
  ]);
  // Keep the title to the left of the sun and above the foothills.
  const size = title.length > 65 ? 51 : title.length > 44 ? 62 : title.length > 24 ? 76 : 98;
  return new ImageResponse(
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column",
      backgroundImage: `url(data:image/jpeg;base64,${artwork.toString("base64")})`,
      color: "#171715", fontFamily: "Literata", padding: "0 0 104px 76px",
      justifyContent: "center", alignItems: "flex-start",
    }}>
      {kicker && (
        <div style={{
          display: "flex", fontFamily: "Plex", fontSize: 26, letterSpacing: 2.4,
          textTransform: "uppercase", color: "#af3d24", marginBottom: 24,
        }}>
          {kicker}
        </div>
      )}
      <div style={{
        display: "flex", fontSize: size, letterSpacing: -0.03 * size,
        lineHeight: 1.1, width: 658, textWrap: "balance", overflowWrap: "break-word",
      }}>
        {title}
      </div>
      <div style={{ display: "flex", width: 585, fontSize: 34, lineHeight: 1.3, marginTop: 32 }}>
        {byline}
      </div>
    </div>,
    {
      ...OG_SIZE,
      fonts: [
        { name: "Literata", data: display, weight: 400 },
        { name: "Plex", data: mono, weight: 400 },
      ],
    },
  );
}

export function renderHomeCard({ line }: { line: string }) {
  return renderArticleCard({ title: NAME, byline: line });
}
