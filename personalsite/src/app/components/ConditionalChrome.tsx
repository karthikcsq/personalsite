"use client";

import PlayerProvider from "@/app/_home/player/Player";
import BackFade from "@/app/_home/player/BackFade";
import ViewTracker from "@/app/components/ViewTracker";

// Site-wide chrome. The music player lives here so it keeps playing between
// pages; the view counter so it sees every navigation.
export default function ConditionalChrome({ children }: { children: React.ReactNode }) {
  return (
    <PlayerProvider>
      <BackFade />
      <ViewTracker />
      {children}
    </PlayerProvider>
  );
}
