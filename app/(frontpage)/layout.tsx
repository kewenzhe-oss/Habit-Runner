import { PostSomaAnalytics } from "@/components/analytics/post-soma-analytics"
import Footer from "@/components/layout/footer"
import { PublicNavbar } from "@/components/layout/public-navbar"

interface FrontPageLayoutProps {
  children: React.ReactNode
}

export default function FrontPageLayout({ children }: FrontPageLayoutProps) {
  return (
    <>
      <PublicNavbar />
      {children}
      <Footer locale="zh" variant="public" />
      <PostSomaAnalytics />
    </>
  )
}
