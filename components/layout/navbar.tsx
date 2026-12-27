"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { User } from "next-auth"

import { siteConfig } from "@/config/site"
import { getDictionary, Locale, useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Icons } from "@/components/icons"
import { NavigationPending } from "@/components/layout/navigation-pending"
import { ModeToggle } from "@/components/mode-toggle"
import { UserNavDisplay } from "@/components/user/user-nav-display"

const QuickAddHabitModal = dynamic(
  () =>
    import("@/components/dashboard/quick-add-habit-modal").then(
      (mod) => mod.QuickAddHabitModal
    ),
  { ssr: false }
)

interface NavbarProps extends React.HTMLAttributes<HTMLDivElement> {
  user: Pick<User, "name" | "image" | "email">
  isAuthenticated?: boolean
  locale?: Locale
  variant?: "app" | "public"
}

export default function Navbar({
  user,
  isAuthenticated = Boolean(user.email),
  locale: explicitLocale,
  variant = "app",
}: NavbarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const i18n = useI18n()
  const [quickAddOpen, setQuickAddOpen] = React.useState(false)
  const [quickAddMounted, setQuickAddMounted] = React.useState(false)
  const quickAddTriggerRef = React.useRef<HTMLButtonElement>(null)

  const activeLocale = explicitLocale ?? i18n.locale
  const dict = explicitLocale ? getDictionary(explicitLocale) : i18n.dict
  const isZh = activeLocale === "zh"

  const navLinks =
    variant === "public"
      ? [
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
        ]

  const mobileLinks =
    variant === "public"
      ? [
          {
            title: isZh ? "首页" : "Home",
            href: "/",
            icon: "dashboard" as const,
          },
          {
            title: isZh ? "关于" : "About",
            href: "/about",
            icon: "userAlt" as const,
          },
          {
            title: isZh ? "搜索" : "Search",
            href: "/search",
            icon: "globe" as const,
          },
        ]
      : [
          {
            title: dict.nav.links.dashboard,
            href: "/dashboard",
            icon: "dashboard" as const,
          },
          {
            title: dict.nav.links.insights,
            href: "/insights",
            icon: "history" as const,
          },
          {
            title: dict.nav.links.settings,
            href: "/settings",
            icon: "settings" as const,
          },
        ]

  return (
    <>
      <header className="sticky top-0 z-40 w-full select-none border-b bg-background/95 backdrop-blur [container:app-navbar/inline-size] supports-[backdrop-filter]:bg-background/60">
        <nav className="app-navbar-bar mx-auto flex min-h-14 max-w-4xl items-center justify-between px-3 sm:px-6 md:min-h-16 md:px-8">
          {/* Brand */}
          <div className="flex items-center gap-6">
            <Link
              href={variant === "public" ? "/" : "/dashboard"}
              aria-label={dict.nav.brand || siteConfig.name}
              className="app-navbar-brand flex min-h-11 min-w-11 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Image
                src="/habit-runner-mark-20261104.svg"
                alt=""
                aria-hidden="true"
                width={24}
                height={24}
                priority
                className="h-6 w-6 shrink-0"
              />
              <span className="app-navbar-wordmark hidden text-base font-bold tracking-tight text-foreground min-[360px]:inline">
                {dict.nav.brand || siteConfig.name}
              </span>
            </Link>

            {/* Navigation Links */}
            <div className="hidden items-center gap-1 md:flex">
              {navLinks.map((item, index) => {
                const isActive =
                  !item.external &&
                  (pathname === item.href ||
                    (item.href !== "/dashboard" &&
                      pathname.startsWith(item.href)))
                return (
                  <Link
                    key={index}
                    href={item.href}
                    target={item.external ? "_blank" : undefined}
                    rel={item.external ? "noreferrer" : undefined}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "bg-muted font-semibold text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    )}
                  >
                    <NavigationPending />
                    {item.title}
                  </Link>
                )
              })}
            </div>
          </div>

          {/* Right user nav & Quick Add / CTA */}
          <div className="app-navbar-controls flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="app-navbar-icon-button md:hidden">
              <ModeToggle locale={activeLocale} />
            </div>
            {variant === "public" ? (
              <Link
                href={
                  isAuthenticated
                    ? "/dashboard"
                    : "/signin?redirect=%2Fdashboard"
                }
                className="app-navbar-action inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 active:bg-primary/80"
              >
                <span className="[overflow-wrap:anywhere]">
                  {isAuthenticated
                    ? isZh
                      ? "进入看板"
                      : "Open Dashboard"
                    : isZh
                      ? "开始使用"
                      : "Get started"}
                </span>
                <Icons.next className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <button
                  ref={quickAddTriggerRef}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setQuickAddMounted(true)
                    setQuickAddOpen(true)
                  }}
                  className="app-navbar-action inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 active:bg-primary/80"
                >
                  <Icons.add className="h-3.5 w-3.5" />
                  <span className="[overflow-wrap:anywhere]">
                    {dict.nav.actions.addItem}
                  </span>
                </button>
                {quickAddMounted && (
                  <QuickAddHabitModal
                    open={quickAddOpen}
                    onOpenChange={setQuickAddOpen}
                    getReturnFocus={() => quickAddTriggerRef.current}
                    isAuthenticated={isAuthenticated}
                    onSuccess={() => router.refresh()}
                  />
                )}
              </>
            )}
            {(variant !== "public" || isAuthenticated) && (
              <div className="app-navbar-icon-button">
                <UserNavDisplay
                  isAuthenticated={isAuthenticated}
                  user={{
                    name: user?.name,
                    image: user?.image,
                    email: user?.email,
                  }}
                  locale={explicitLocale}
                />
              </div>
            )}
          </div>
        </nav>
      </header>
      <nav
        aria-label={
          variant === "public"
            ? "Public navigation"
            : dict.nav.mobileAria.mobileNavLabel
        }
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-3">
          {mobileLinks.map((item) => {
            const Icon = Icons[item.icon || "next"]
            const isActive =
              pathname === item.href ||
              (item.href !== "/" &&
                item.href !== "/dashboard" &&
                pathname.startsWith(item.href))
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <NavigationPending>
                  <Icon className="h-5 w-5" />
                </NavigationPending>
                <span className="max-w-full [overflow-wrap:anywhere]">
                  {item.title}
                </span>
              </Link>
            )
          })}
        </div>
      </nav>
    </>
  )
}
