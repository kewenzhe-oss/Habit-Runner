import { getDictionary } from "@/lib/i18n"
import { Toaster } from "@/components/ui/toaster"
import { PostSomaAnalytics } from "@/components/analytics/post-soma-analytics"
import Footer from "@/components/layout/footer"
import { PublicNavbar } from "@/components/layout/public-navbar"
import { SkipToContentLink } from "@/components/layout/skip-to-content-link"

interface MarketingLayoutProps {
  children: React.ReactNode
}

export default function MarketingLayout({ children }: MarketingLayoutProps) {
  const dict = getDictionary("zh")

  return (
    <div lang="zh-CN" className="flex min-h-screen flex-col">
      <SkipToContentLink locale="zh" />
      <PublicNavbar locale="zh" />
      {children}
      <Footer locale="zh" variant="public" />
      <PostSomaAnalytics />
      <Toaster closeLabel={dict.common.notifications.closeNotification} />
    </div>
  )
}
