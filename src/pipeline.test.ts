import { InboundLeadTransformer as T } from "./pipeline";

describe("fractional time horizons", () => {
  test("scores decimal strings the same as equivalent numeric values", () => {
    const stringValue = T.processRecord({ estimated_liquid_assets: 100000, time_horizon_years: "0.5" });
    const numberValue = T.processRecord({ estimated_liquid_assets: 100000, time_horizon_years: 0.5 });

    expect(stringValue.timeHorizon).toBe(0.5);
    expect(stringValue.leadScore).toBe(numberValue.leadScore);
    expect(stringValue.priorityTier).toBe(numberValue.priorityTier);
  });
});

describe("negative time horizons", () => {
  test("normalizes negative numbers and strings to zero", () => {
    expect(T.processRecord({ time_horizon_years: -3 }).timeHorizon).toBe(0);
    expect(T.processRecord({ time_horizon_years: "-3" }).timeHorizon).toBe(0);
  });
});
