import { Metadata } from "next"

import { getDictionary } from "@/lib/i18n"
import { PRIVATE_ROBOTS } from "@/lib/seo"
import {
  AuthPageSearchParams,
  AuthPageView,
} from "@/components/auth/auth-page-view"

const dict = getDictionary("en")

export const metadata: Metadata = {
  title: dict.auth.signUp.title,
  description: dict.auth.signUp.subtitle,
  robots: PRIVATE_ROBOTS,
}

interface SignupProps {
  searchParams?: AuthPageSearchParams
}

export default async function Signup({ searchParams }: SignupProps) {
  return <AuthPageView mode="signUp" searchParams={searchParams} />
}
