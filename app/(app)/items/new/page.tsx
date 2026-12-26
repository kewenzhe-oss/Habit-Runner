import { Metadata } from "next"
import { redirect } from "next/navigation"

import { buildSignInUrl } from "@/lib/auth-redirect"
import { getDictionary } from "@/lib/i18n"
import { getRequestLocale } from "@/lib/i18n/server"
import { getCurrentUser } from "@/lib/session"
import { RestorableNewItemForm } from "@/components/items/restorable-new-item-form"
import { Shell } from "@/components/layout/shell"

export async function generateMetadata(): Promise<Metadata> {
  const dict = getDictionary(await getRequestLocale())
  return {
    title: dict.item.newPage.title,
    description: dict.item.newPage.description,
  }
}

interface NewItemPageProps {
  searchParams?: Promise<{ restore?: string; draft?: string }>
}

export default async function NewItemPage({ searchParams }: NewItemPageProps) {
  const user = await getCurrentUser()
  const params = searchParams ? await searchParams : {}
  const shouldRestore = params.restore === "1"

  if (!user) {
    redirect(
      buildSignInUrl(
        shouldRestore
          ? "/items/new?restore=1"
          : params.draft === "1"
            ? "/items/new?draft=1"
            : "/items/new"
      )
    )
  }

  return (
    <Shell className="max-w-3xl">
      <RestorableNewItemForm
        restore={shouldRestore}
        transfer={params.draft === "1"}
      />
    </Shell>
  )
}
