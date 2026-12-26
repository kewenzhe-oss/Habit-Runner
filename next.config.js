const isDevelopment = process.env.NODE_ENV !== "production"

function getConfiguredOrigin(value) {
  if (!value) return ""
  try {
    return new URL(value).origin
  } catch {
    return ""
  }
}

const umamiOrigin = getConfiguredOrigin(
  process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL
)
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com${isDevelopment ? " 'unsafe-eval'" : ""}${umamiOrigin ? ` ${umamiOrigin}` : ""}`,
  `connect-src 'self' https://www.google-analytics.com https://*.google-analytics.com${isDevelopment ? " ws: http:" : ""}${umamiOrigin ? ` ${umamiOrigin}` : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ")

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: [
      "@remixicon/react",
      "recharts",
      "@radix-ui/react-avatar",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-popover",
      "@radix-ui/react-scroll-area",
      "@radix-ui/react-toast",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
        ],
      },
    ]
  },
  async redirects() {
    return [
      { source: "/today", destination: "/dashboard", permanent: false },
      { source: "/items", destination: "/dashboard", permanent: false },
      {
        source: "/dashboard/settings",
        destination: "/settings",
        permanent: false,
      },
      {
        source: "/dashboard/activities",
        destination: "/dashboard",
        permanent: false,
      },
      {
        source: "/dashboard/activities/:activityId",
        destination: "/items/:activityId",
        permanent: false,
      },
      {
        source: "/dashboard/activities/:activityId/settings",
        destination: "/items/:activityId/edit",
        permanent: false,
      },
    ]
  },
}

module.exports = nextConfig
