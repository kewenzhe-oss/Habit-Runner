import { render, screen } from "@testing-library/react"

import { I18nProvider } from "@/lib/i18n"
import type { MigrationPlan } from "@/lib/migration/conflict-resolver"
import { LocalMigrationDialog } from "@/components/migration/local-migration-dialog"

const conflictPlan: MigrationPlan = {
  totalLocalCount: 1,
  localOnlyCount: 0,
  identicalCount: 0,
  conflictCount: 1,
  analyses: [
    {
      localId: "local-reading",
      status: "conflict",
      selectedAction: "keep_both",
      differences: [],
      localItem: {
        localId: "local-reading",
        payload: {
          title: "Reading",
          type: "HABIT",
          targetAmount: 20,
          unitType: "TIME",
          unitLabel: "minutes",
          layer: "CRAFT",
        },
      },
      cloudItem: {
        id: "cloud-reading",
        title: "Reading",
        type: "HABIT",
        targetAmount: 30,
        unitType: "TIME",
        unitLabel: "minutes",
        frequencyDays: "1,2,3",
        whyPrompt: "Keep learning",
      } as any,
    },
  ],
}

describe("LocalMigrationDialog", () => {
  it("uses English copy and exposes the selected conflict resolution", () => {
    render(
      <I18nProvider initialLocale="en">
        <LocalMigrationDialog
          open
          onOpenChange={jest.fn()}
          email="demo@example.com"
          isAnalyzing={false}
          isMerging={false}
          step="review"
          migrationPlan={conflictPlan}
          mergeStats={null}
          onUpdateItemAction={jest.fn()}
          onBatchResolve={jest.fn()}
          onExecuteMerge={jest.fn()}
          onDismiss={jest.fn()}
          onCleanLocalData={jest.fn()}
          onKeepLocalBackup={jest.fn()}
        />
      </I18nProvider>
    )

    expect(
      screen.getByRole("group", { name: "Resolution for Reading" })
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Keep Both" })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    expect(screen.getByText("Content differs")).toBeInTheDocument()
    expect(screen.queryByText("内容存在差异")).not.toBeInTheDocument()
  })
})
