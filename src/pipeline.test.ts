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


describe("reserved North American numbering codes", () => {
  test.each(["211-555-1234", "555-211-1234", "9115551234"])(
    "rejects reserved N11 prefix %s",
    (phone) => {
      expect(T.normalizePhone(phone)).toBe("");
    },
  );

  test("continues to accept ordinary NANP numbers", () => {
    expect(T.normalizePhone("212-555-1234")).toBe("+12125551234");
  });
});


describe("decimal time horizon strings", () => {
  test("does not interpret hexadecimal strings as years", () => {
    expect(T.processRecord({ time_horizon_years: "0x10" }).timeHorizon).toBe(0);
  });

  test("continues to accept decimal and scientific notation", () => {
    expect(T.processRecord({ time_horizon_years: ".5" }).timeHorizon).toBe(0.5);
    expect(T.processRecord({ time_horizon_years: "1e1" }).timeHorizon).toBe(10);
  });
});
