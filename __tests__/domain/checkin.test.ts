import { deriveHabitCheckIn, getHabitRecordingUnit } from "@/lib/domain/checkin"

const habit = {
  title: "阅读",
  unitType: "COUNT",
  targetAmount: 10,
  unitLabel: "页",
}

describe("habit check-in derivation", () => {
  it.each([
    [0, "REST", "REST", 0],
    [5, "COMPLETED", "LOW", 50],
    [8, "COMPLETED", "NORMAL", 80],
    [12, "COMPLETED", "HIGH", 120],
  ] as const)("maps %s units to %s/%s", (amount, status, energy, rate) => {
    expect(deriveHabitCheckIn(habit, { actualAmount: amount })).toMatchObject({
      status,
      actualEnergy: energy,
      completionRate: rate,
    })
  })

  it("normalizes binary records to normal or rest", () => {
    const binary = { title: "服药", unitType: "BINARY", targetAmount: 1 }
    expect(deriveHabitCheckIn(binary, { actualAmount: 9 }).actualAmount).toBe(1)
    expect(deriveHabitCheckIn(binary, { actualAmount: 0 }).actualEnergy).toBe(
      "REST"
    )
  })

  it("rejects impossible values", () => {
    expect(() => deriveHabitCheckIn(habit, { actualAmount: -1 })).toThrow(
      "Actual amount"
    )
  })

  it("generates English action text for English clients", () => {
    expect(
      deriveHabitCheckIn(
        {
          title: "Read",
          unitType: "COUNT",
          targetAmount: 10,
          unitLabel: "pages",
        },
        { actualAmount: 8 },
        "en"
      ).actionText
    ).toBe("Completed 8 pages (80% · NORMAL)")
  })

  it("resolves legacy metadata from the normal energy preset", () => {
    const legacyHabit = {
      title: "阅读",
      unitType: null,
      targetAmount: null,
      unitLabel: null,
      actionPresets: [
        {
          energyLevel: "NORMAL",
          actionText: "阅读 12 页",
          description: JSON.stringify({
            unitType: "COUNT",
            targetAmount: 12,
            unitLabel: "页",
          }),
        },
      ],
    }

    expect(getHabitRecordingUnit(legacyHabit, "zh")).toEqual({
      unitType: "COUNT",
      targetAmount: 12,
      unitLabel: "页",
    })
  })

  it("infers a legacy recording unit from normal preset text", () => {
    const legacyHabit = {
      title: "伸展",
      unitType: null,
      targetAmount: null,
      unitLabel: null,
      actionPresets: [
        {
          energyLevel: "NORMAL",
          actionText: "伸展 8 分钟",
          description: "A plain-text preset",
        },
      ],
    }

    expect(getHabitRecordingUnit(legacyHabit, "en")).toEqual({
      unitType: "TIME",
      targetAmount: 8,
      unitLabel: "分钟",
    })
  })

  it("fills missing target metadata from a matching legacy preset", () => {
    const partiallyMigratedHabit = {
      title: "写作",
      unitType: "COUNT",
      targetAmount: null,
      unitLabel: null,
      actionPresets: [
        {
          energyLevel: "NORMAL",
          actionText: "写 500 字",
          description: JSON.stringify({
            unitType: "COUNT",
            targetAmount: 500,
            unitLabel: "字",
          }),
        },
      ],
    }

    expect(getHabitRecordingUnit(partiallyMigratedHabit, "zh")).toEqual({
      unitType: "COUNT",
      targetAmount: 500,
      unitLabel: "字",
    })
  })

  it("preserves measured semantics from partial legacy target metadata", () => {
    const partiallyMigratedHabit = {
      title: "Reading",
      unitType: null,
      targetAmount: 10,
      unitLabel: "pages",
      actionPresets: [],
    }

    expect(getHabitRecordingUnit(partiallyMigratedHabit, "en")).toEqual({
      unitType: "COUNT",
      targetAmount: 10,
      unitLabel: "pages",
    })
  })
})
