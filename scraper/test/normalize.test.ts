import { describe, expect, it } from "vitest";
import { aggregateStatus, normalizeMark } from "../src/normalize.js";

describe("normalizeMark", () => {
  it("通常運航の記号を operating に正規化する（表記ゆれを吸収）", () => {
    expect(normalizeMark("◯")).toBe("operating"); // 安栄 U+25EF
    expect(normalizeMark("〇")).toBe("operating"); // YKF U+3007
    expect(normalizeMark("○")).toBe("operating");
  });

  it("欠航・一部運休・便なしの記号を正規化する", () => {
    expect(normalizeMark("✕")).toBe("suspended"); // 安栄 U+2715
    expect(normalizeMark("×")).toBe("suspended"); // YKF U+00D7
    expect(normalizeMark("△")).toBe("partial");
    expect(normalizeMark("―")).toBe("noservice");
  });

  it("未知の記号は null", () => {
    expect(normalizeMark("")).toBeNull();
    expect(normalizeMark("bus")).toBeNull();
  });
});

describe("aggregateStatus", () => {
  it("全便同じならその値", () => {
    expect(aggregateStatus(["operating", "operating"])).toBe("operating");
    expect(aggregateStatus(["suspended", "suspended", "suspended"])).toBe("suspended");
  });

  it("通常と欠航の混在は partial", () => {
    expect(aggregateStatus(["operating", "suspended"])).toBe("partial");
  });

  it("欠航のみなら suspended", () => {
    expect(aggregateStatus(["suspended", "suspended"])).toBe("suspended");
  });

  it("空なら unknown", () => {
    expect(aggregateStatus([])).toBe("unknown");
  });

  it("便なしを含む全通常は operating 扱い", () => {
    expect(aggregateStatus(["operating", "noservice"])).toBe("operating");
  });
});
