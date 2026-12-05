import { Metadata } from "next"

import { getDictionary } from "@/lib/i18n"
import { PRIVATE_ROBOTS } from "@/lib/seo"
import {
  AuthPageSearchParams,
  AuthPageView,
} from "@/components/auth/auth-page-view"

const dict = getDictionary("en")

export const metadata: Metadata = {
  title: dict.auth.signIn.title,
  description: dict.auth.signIn.subtitle,
  robots: PRIVATE_ROBOTS,
}

interface SigninProps {
  searchParams?: AuthPageSearchParams
}

export default async function Signin({ searchParams }: SigninProps) {
  return <AuthPageView mode="signIn" searchParams={searchParams} />
}
