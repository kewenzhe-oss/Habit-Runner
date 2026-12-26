import { Metadata } from "next"

import { buildPageMetadata } from "@/lib/seo"
import { createWebApplicationJsonLd } from "@/lib/structured-data"
import AdaptiveRhythmSection from "@/components/pages/adaptive-rhythm-section"
import OpenSource from "@/components/pages/opensource"
import { PublicHero } from "@/components/pages/public-hero"
import TraceHistorySection from "@/components/pages/trace-history-section"
import { PWARedirect } from "@/components/pwa-redirect"
import { StructuredData } from "@/components/seo/structured-data"

export const metadata: Metadata = buildPageMetadata({
  title: "Habit Runner — Energy-Adaptive Habit Tracking",
  description:
    "Build habits, reduce unwanted behaviors, and finish tasks with High, Normal, Low, and Rest actions that adapt to the energy you actually have.",
  path: "/",
  absoluteTitle: true,
})

export default function Home() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex-1 scroll-mt-16 focus-visible:outline-none"
    >
      <StructuredData
        id="habit-runner-web-application"
        data={createWebApplicationJsonLd()}
      />
      {/* 1. Hero: Today Action Workspace (Visual 1) */}
      <PublicHero />

      {/* 2. Differentiator: Adaptive 4-Tier Energy & Micro-Actions (Visual 2) */}
      <AdaptiveRhythmSection />

      {/* 3. Proof of Time: 4-Week Rhythm Matrix & Trace History (Visual 3) */}
      <TraceHistorySection />

      {/* 4. Open Source & Philosophy */}
      <OpenSource />

      <PWARedirect />
    </main>
  )
}
