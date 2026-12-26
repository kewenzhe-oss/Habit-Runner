import { getDictionary } from "@/lib/i18n"
import { Toaster } from "@/components/ui/toaster"
import { PostSomaAnalytics } from "@/components/analytics/post-soma-analytics"
import Footer from "@/components/layout/footer"
import { PublicNavbar } from "@/components/layout/public-navbar"
import { SkipToContentLink } from "@/components/layout/skip-to-content-link"

interface FrontPageLayoutProps {
  children: React.ReactNode
}

export default function FrontPageLayout({ children }: FrontPageLayoutProps) {
  const dict = getDictionary("en")

  return (
    <div lang="en" className="flex min-h-screen flex-col">
      <SkipToContentLink locale="en" />
      <PublicNavbar locale="en" />
      {children}
      <Footer locale="en" variant="public" />
      <PostSomaAnalytics />
      <Toaster closeLabel={dict.common.notifications.closeNotification} />
    </div>
  )
}
