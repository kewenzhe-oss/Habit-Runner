"use client"

import * as React from "react"
import Link from "next/link"

import { siteConfig } from "@/config/site"
import { getDictionary, Locale, useI18n } from "@/lib/i18n"

import { ModeToggle } from "../mode-toggle"

interface FooterProps {
  locale?: Locale
  variant?: "app" | "public"
}

export default function Footer({
  locale: explicitLocale,
  variant = "app",
}: FooterProps) {
  const i18n = useI18n()
  const activeLocale = explicitLocale ?? i18n.locale
  const dict = explicitLocale ? getDictionary(explicitLocale) : i18n.dict
  const isZh = activeLocale === "zh"

  const navLinks =
    variant === "public"
      ? [
          { title: isZh ? "首页" : "Home", href: "/", external: false },
          { title: isZh ? "关于" : "About", href: "/about", external: false },
          {
            title: isZh ? "站内搜索" : "Search",
            href: "/search",
            external: false,
          },
          {
            title: isZh ? "开源源码" : "Source",
            href: siteConfig.links.github,
            external: true,
          },
        ]
      : [
          {
            title: dict.nav.links.dashboard,
            href: "/dashboard",
            external: false,
          },
          {
            title: dict.nav.links.insights,
            href: "/insights",
            external: false,
          },
          {
            title: dict.nav.links.settings,
            href: "/settings",
            external: false,
          },
          { title: isZh ? "关于" : "About", href: "/about", external: false },
        ]

  const machineLinks = [
    { title: "llms.txt", href: "/llms.txt" },
    { title: "Full AI context", href: "/llms-full.txt" },
    { title: "Citation guide", href: "/about#citation" },
  ]

  return (
    <footer className="mt-auto border-t bg-muted/15">
      <div className="mx-auto w-full max-w-4xl px-4 py-4 sm:px-6 md:px-8">
        {/* Main Row: Brand & Slogan on Left, Nav & One-click Theme Toggle on Right */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-foreground">
              {dict.nav.brand || siteConfig.name}
            </span>
            <span className="hidden text-muted-foreground/30 sm:inline">·</span>
            <span className="text-muted-foreground">
              {dict.landing.footer.slogan}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <nav
              aria-label={dict.nav.footerNavLabel}
              className="flex flex-wrap items-center gap-3"
            >
              {navLinks.map((item, index) => (
                <Link
                  key={index}
                  href={item.href}
                  target={item.external ? "_blank" : undefined}
                  rel={item.external ? "noreferrer" : undefined}
                  className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
                >
                  {item.title}
                </Link>
              ))}
            </nav>
            <div className="h-3 w-px shrink-0 bg-border/80" />
            <ModeToggle locale={activeLocale} />
          </div>
        </div>

        {/* Compact Sub-row: Copyright, AI Context links, and Philosophy */}
        <div className="mt-3 flex flex-col items-start justify-between gap-2 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              © {new Date().getFullYear()} {siteConfig.name}.{" "}
              {dict.landing.footer.allRightsReserved}
            </span>
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            <span>by postsoma-2050</span>
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            {machineLinks.map((item, idx) => (
              <React.Fragment key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center text-muted-foreground transition-colors hover:text-foreground hover:underline"
                >
                  {item.title}
                </Link>
                {idx < machineLinks.length - 1 && (
                  <span className="text-muted-foreground" aria-hidden="true">
                    ·
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>

          <span className="text-muted-foreground">
            {dict.landing.footer.philosophy}
          </span>
        </div>
      </div>
    </footer>
  )
}
