import { describe, expect, it } from "vitest";

import { formatAgo, formatMs, formatNumber, periodWindow } from "./format";

describe("formatação", () => {
  it("segue o padrão brasileiro do design", () => {
    expect(formatNumber(1284)).toBe("1.284");
    expect(formatMs(57.4)).toBe("57");
    expect(formatMs(2.63)).toBe("2,6");
    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(formatAgo("2026-12-01T11:58:00Z", now)).toBe("há 2 min");
    expect(formatAgo("2026-12-01T09:00:00Z", now)).toBe("há 3 h");
  });

  it("calcula a janela do período e a do período anterior", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(periodWindow("1h", 0, now)).toEqual({
      from: "2026-12-01T11:00:00.000Z",
      to: "2026-12-01T12:00:00.000Z",
    });
    expect(periodWindow("1h", 1, now).to).toBe("2026-12-01T11:00:00.000Z");
  });
});
