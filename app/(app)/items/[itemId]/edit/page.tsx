import { Metadata } from "next"
import { notFound, redirect } from "next/navigation"

import { getUserItemById } from "@/lib/api/items"
import { authOptions } from "@/lib/auth"
import { getDictionary } from "@/lib/i18n"
import { getRequestLocale } from "@/lib/i18n/server"
import { getCurrentUser } from "@/lib/session"
import { ItemForm } from "@/components/items/item-form"
import { Shell } from "@/components/layout/shell"

interface ItemEditPageProps {
  params: Promise<{ itemId: string }>
}

export async function generateMetadata(): Promise<Metadata> {
  const dict = getDictionary(await getRequestLocale())
  return {
    title: dict.item.editPage.title,
    description: dict.item.editPage.description,
  }
}

export default async function ItemEditPage({ params }: ItemEditPageProps) {
  const { itemId } = await params
  const user = await getCurrentUser()

  if (!user) {
    redirect(authOptions?.pages?.signIn || "/signin")
  }

  const item = await getUserItemById(itemId, user.id)

  if (!item) {
    notFound()
  }

  return (
    <Shell className="max-w-3xl">
      <ItemForm initialItem={item} mode="edit" />
    </Shell>
  )
}
