import { InboundLeadTransformer as T } from "../src/pipeline";

describe("InboundLeadTransformer", () => {
  test("normalizes 10-digit US phone numbers", () => {
    expect(T.normalizePhone("(813) 555-0199")).toBe("+18135550199");
  });
  test("normalizes 11-digit numbers starting with 1", () => {
    expect(T.normalizePhone("1-813-555-0199")).toBe("+18135550199");
  });
  test("rejects numbers that are not valid US numbers", () => {
    expect(T.normalizePhone("12345")).toBe("");
    expect(T.normalizePhone("Call 813-555-0199")).toBe("");
    expect(T.normalizePhone("1-800-FLOWERS")).toBe("");
    expect(T.normalizePhone(undefined)).toBe("");
  });
  test("rejects NANP area and central-office codes beginning with 0 or 1", () => {
    expect(T.normalizePhone("123-555-0199")).toBe("");
    expect(T.normalizePhone("1-123-555-0199")).toBe("");
    expect(T.normalizePhone("202-155-0199")).toBe("");
    expect(T.normalizePhone("1-202-155-0199")).toBe("");
    expect(T.normalizePhone("1-202-555-0199")).toBe("+12025550199");
  });
  test("normalizes and validates email", () => {
    expect(T.normalizeEmail("  JANE.DOE@Example.com ")).toBe("jane.doe@example.com");
    expect(T.normalizeEmail("not-an-email")).toBe("");
  });
  test("rejects malformed email domain labels while allowing Unicode labels", () => {
    for (const address of ["person@example..com", "person@-example.com", "person@example-.com"]) {
      expect(T.normalizeEmail(address)).toBe("");
    }
    expect(T.normalizeEmail("person@exämple.invalid")).toBe("person@exämple.invalid");
  });
  test("rejects leading, trailing, and consecutive dots in the local part", () => {
    for (const address of [".person@example.com", "person.@example.com", "first..last@example.com"]) {
      expect(T.normalizeEmail(address)).toBe("");
    }
    expect(T.normalizeEmail("first.last+tag@example.com")).toBe("first.last+tag@example.com");
  });
  test("high assets and near-term horizon is TIER_1_EXPEDITE", () => {
    const lead = T.processRecord({
      first_name: "Jane", last_name: "Doe", contact_email: "JANE.DOE@example.com",
      contact_phone: "813-555-0123", estimated_liquid_assets: "$350,000", time_horizon_years: 2,
    });
    expect(lead.email).toBe("jane.doe@example.com");
    expect(lead.phoneE164).toBe("+18135550123");
    expect(lead.leadScore).toBe(75);
    expect(lead.priorityTier).toBe("TIER_1_EXPEDITE");
  });
  test("tiny assets are DISQUALIFIED regardless of score", () => {
    const lead = T.processRecord({ estimated_liquid_assets: 10000, time_horizon_years: 1 });
    expect(lead.priorityTier).toBe("DISQUALIFIED");
  });
  test("non-finite direct asset inputs cannot receive a qualified tier", () => {
    expect(T.scoreLead(Infinity, 1).tier).toBe("DISQUALIFIED");
    expect(T.scoreLead(NaN, 1).tier).toBe("DISQUALIFIED");
  });
  test("mid assets and long horizon is nurture", () => {
    const lead = T.processRecord({ estimated_liquid_assets: 50000, time_horizon_years: 25 });
    expect(lead.priorityTier).toBe("TIER_3_NURTURE");
  });
  test("handles missing name", () => {
    expect(T.processRecord({}).fullName).toBe("Anonymous Lead");
  });
});

describe("parseAssets", () => {
  const parse = T.parseAssets;
  it("parses plain numbers and currency strings", () => {
    expect(parse(250000)).toBe(250000);
    expect(parse("$250,000")).toBe(250000);
  });
  it("parses k and m suffixes", () => {
    expect(parse("250k")).toBe(250000);
    expect(parse("1.5m")).toBe(1500000);
    expect(parse(" 2M ")).toBe(2000000);
  });
  it("returns 0 for junk, negative, or missing input", () => {
    expect(parse("abc")).toBe(0);
    expect(parse("-5000")).toBe(0);
    expect(parse(-5)).toBe(0);
    expect(parse(undefined)).toBe(0);
  });
  it("returns 0 when suffix scaling would overflow to infinity", () => {
    expect(parse("9".repeat(400) + "m")).toBe(0);
  });
  it("scores a '1.5m' lead as high value instead of disqualifying it", () => {
    const lead = T.processRecord({ first_name: "Jane", last_name: "Doe", estimated_liquid_assets: "1.5m", time_horizon_years: 2 });
    expect(lead.liquidAssets).toBe(1500000);
    expect(lead.priorityTier).toBe("TIER_1_EXPEDITE");
  });
});

describe("strict asset amount grouping", () => {
  test("rejects malformed comma grouping instead of inflating the amount", () => {
    expect(T.parseAssets("$25,000,0")).toBe(0);
    const lead = T.processRecord({ estimated_liquid_assets: "$25,000,0", time_horizon_years: 2 });
    expect(lead.liquidAssets).toBe(0);
    expect(lead.priorityTier).toBe("DISQUALIFIED");
  });

  test("continues to parse valid grouping and decimal suffixes", () => {
    expect(T.parseAssets("$25,000")).toBe(25000);
    expect(T.parseAssets("1,500k")).toBe(1500000);
    expect(T.parseAssets("1.5m")).toBe(1500000);
  });
});
