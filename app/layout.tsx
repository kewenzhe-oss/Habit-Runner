import "./globals.css"

import { Metadata, Viewport } from "next"
import { Inter } from "next/font/google"
import NextTopLoader from "nextjs-toploader"

import { siteConfig } from "@/config/site"
import {
  createOrganizationJsonLd,
  createWebsiteJsonLd,
} from "@/lib/structured-data"
import { cn } from "@/lib/utils"
import { StructuredData } from "@/components/seo/structured-data"
import { ThemeProvider } from "@/components/theme-provider"

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" })

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url.base),
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  keywords: siteConfig.keywords,
  authors: [
    {
      name: siteConfig.author,
      url: siteConfig.url.author,
    },
  ],
  creator: siteConfig.author,
  applicationName: siteConfig.name,
  category: "lifestyle",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteConfig.url.base,
    title: siteConfig.name,
    description: siteConfig.description,
    siteName: siteConfig.name,
    images: [
      {
        url: siteConfig.ogImage,
        width: 1200,
        height: 630,
        alt: siteConfig.name,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.name,
    description: siteConfig.description,
    images: [siteConfig.ogImage],
  },
  icons: {
    icon: [
      {
        url: "/favicon-promise-20261104.ico",
        type: "image/x-icon",
      },
      {
        url: "/favicon-promise-16-20261104.png",
        type: "image/png",
        sizes: "16x16",
      },
      {
        url: "/favicon-promise-32-20261104.png",
        type: "image/png",
        sizes: "32x32",
      },
    ],
    shortcut: "/favicon-promise-20261104.ico",
    apple: [
      {
        url: "/apple-touch-promise-20261104.png",
        type: "image/png",
        sizes: "180x180",
      },
    ],
    other: [
      {
        rel: "mask-icon",
        url: "/safari-pinned-tab.svg",
        color: "#000000",
      },
    ],
  },
  manifest: "/site-promise-20261104.webmanifest",
  other: {
    "msapplication-TileColor": "#000000",
    "msapplication-config": "/browserconfig.xml",
  },
}

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f3ee" },
    { media: "(prefers-color-scheme: dark)", color: "#181511" },
  ],
}

interface RootLayoutProps {
  children: React.ReactNode
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="describedby"
          href="/llms.txt"
          type="text/markdown"
          title="Habit Runner machine-readable summary"
        />
        <link
          rel="alternate"
          type="text/plain"
          href="/llms.txt"
          title="LLMs.txt"
        />
        <link
          rel="alternate"
          type="text/plain"
          href="/llms-full.txt"
          title="LLMs-full.txt"
        />
        <StructuredData
          id="habit-runner-organization"
          data={createOrganizationJsonLd()}
        />
        <StructuredData
          id="habit-runner-website"
          data={createWebsiteJsonLd()}
        />
      </head>
      <body className={cn("antialiased", inter.variable)}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
          <NextTopLoader
            color="hsl(var(--state-complete))"
            height={2.5}
            showSpinner={false}
          />
          <div className="flex min-h-screen flex-col bg-background">
            {children}
          </div>
        </ThemeProvider>
      </body>
    </html>
  )
}
