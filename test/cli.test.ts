import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { formatTierJson, formatTierSummary, main, parseLeadBatch } from "../src/cli";

const demoLead = {
  first_name: "Jane",
  last_name: "Doe",
  contact_email: "jane.doe@example.com",
  contact_phone: "555-0101",
  estimated_liquid_assets: "350k",
  time_horizon_years: 2,
};

describe("lead scoring CLI helpers", () => {
  test("parses a JSON array of lead payloads", () => {
    expect(parseLeadBatch(JSON.stringify([demoLead]))).toEqual([demoLead]);
  });

  test("rejects invalid JSON, a non-array root, and non-object entries", () => {
    expect(() => parseLeadBatch("{" )).toThrow("Input must be valid JSON.");
    expect(() => parseLeadBatch(JSON.stringify(demoLead))).toThrow("array of lead objects");
    expect(() => parseLeadBatch(JSON.stringify([null]))).toThrow("Lead 1 must be an object");
  });

  test("rejects values with invalid field types", () => {
    expect(() => parseLeadBatch(JSON.stringify([{ contact_email: 42 }]))).toThrow("contact_email must be a string");
    expect(() => parseLeadBatch(JSON.stringify([{ estimated_liquid_assets: {} }]))).toThrow("estimated_liquid_assets must be a number or string");
  });

  test("prints tier and score without names or contact details", () => {
    const output = formatTierSummary([demoLead]);
    expect(output).toBe("Lead 1: TIER_1_EXPEDITE (score 75)");
    expect(output).not.toContain("Jane");
    expect(output).not.toContain("example.com");
    expect(output).not.toContain("555-0101");
  });

  test("reports an empty batch clearly", () => {
    expect(formatTierSummary([])).toBe("No leads found.");
  });

  test("CLI reads the file path when --json appears before the filename", () => {
    const directory = mkdtempSync(join(tmpdir(), "lead-cli-json-"));
    const inputPath = join(directory, "leads.json");
    writeFileSync(inputPath, JSON.stringify([demoLead]));
    const output = jest.spyOn(console, "log").mockImplementation(() => {});
    try {
      main(["--json", inputPath]);
      expect(JSON.parse(output.mock.calls[0][0])).toEqual([
        { lead: 1, score: 75, tier: "TIER_1_EXPEDITE" },
      ]);
    } finally {
      output.mockRestore();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("reads a JSON batch from stdin when the input path is -", () => {
    const output = jest.spyOn(console, "log").mockImplementation(() => {});
    try {
      main(["--json", "-"], () => JSON.stringify([demoLead]));
      expect(JSON.parse(output.mock.calls[0][0])).toEqual([
        { lead: 1, score: 75, tier: "TIER_1_EXPEDITE" },
      ]);
    } finally {
      output.mockRestore();
    }
  });

  test.each(["estimated_liquid_assets", "time_horizon_years"] as const)(
    "rejects non-finite JSON numbers for %s",
    (field) => {
      expect(() => parseLeadBatch(`[{"${field}":1e400}]`)).toThrow(
        `${field} must be a finite number`,
      );
    },
  );

  test("formats machine-readable results without personal fields", () => {
    const output = JSON.parse(formatTierJson([demoLead]));
    expect(output).toEqual([{ lead: 1, score: 75, tier: "TIER_1_EXPEDITE" }]);
    expect(JSON.stringify(output)).not.toContain("Jane");
    expect(JSON.stringify(output)).not.toContain("example.com");
    expect(JSON.stringify(output)).not.toContain("555-0101");
  });
});
