import { Metadata } from "next"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { getUserCategories } from "@/lib/api/categories"
import { getTodayDashboardData } from "@/lib/api/checkin"
import { getUserToday } from "@/lib/api/user-date"
import { authOptions } from "@/lib/auth"
import { getDailyQuote } from "@/lib/quotes"
import { getCurrentUser } from "@/lib/session"
import { HabitList } from "@/components/dashboard/habit-list"

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Track and manage your daily habits, reduction goals, and tasks.",
}

export default async function DashboardPage() {
  const user = await getCurrentUser()

  if (!user?.id) {
    redirect(authOptions?.pages?.signIn || "/signin")
  }

  const cookieStore = await cookies()
  const cookieLocale = cookieStore.get("habit_runner_locale")?.value
  const quoteLocale = cookieLocale === "en" ? "en" : "zh"

  const todayStr = await getUserToday(user.id, new Date(), user.timezone)
  const [dashboardData, categories] = await Promise.all([
    getTodayDashboardData(user.id, todayStr, user.timezone),
    getUserCategories(user.id),
  ])
  const initialQuote = getDailyQuote(todayStr, quoteLocale)

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Main Action Stream — unified Today Focus Card rendered by HabitList */}
      <HabitList
        key={dashboardData.date}
        initialItems={dashboardData.items}
        initialCategories={categories}
        dailyEnergy={dashboardData.dailyEnergy}
        dailyEnergyNote={dashboardData.dailyEnergyNote}
        dateStr={dashboardData.date}
        userEmail={user.email}
        streakBeforeToday={dashboardData.stats.streakBeforeToday ?? 0}
        initialQuote={initialQuote}
      />
    </div>
  )
}
