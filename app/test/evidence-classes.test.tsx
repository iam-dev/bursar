// #16.6: the front-page evidence panel and the inspector's "Evidence and scope" expander use
// distinct classes. Before the fix both used `.evidence`, so the panel's rule (background, larger
// margin and padding) also restyled the inspector and made every inspector page 24 px taller.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EvidencePanel } from "../src/EvidencePanel.js";

const css = readFileSync(resolve(__dirname, "../src/styles.css"), "utf8");
/** Every rule as [selector, declarations], comments removed. */
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [(m[1] ?? "").trim(), (m[2] ?? "").trim()] as const);
const startsWith = (cls: string) => rules.filter(([sel]) => sel.split(",").some((s) => new RegExp(`^\\.${cls}(?![\\w-])`).test(s.trim())));

afterEach(cleanup);

describe("evidence panel and inspector evidence use distinct classes", () => {
  it("the front-page panel is .recorded-evidence, not .evidence", () => {
    render(<EvidencePanel />);
    const panel = screen.getByTestId("evidence");
    expect(panel.classList.contains("recorded-evidence")).toBe(true);
    expect(panel.classList.contains("evidence")).toBe(false);
  });

  it("the inspector expander keeps .evidence", () => {
    const src = readFileSync(resolve(__dirname, "../src/components/Evidence.tsx"), "utf8");
    expect(src).toContain('<details className="evidence" data-testid="evidence">');
  });

  it("only the inspector's own rules style .evidence, unchanged", () => {
    expect(startsWith("evidence")).toEqual([
      [".evidence", "margin-top: 20px; border: 1px solid #dde4ec; border-radius: 8px; padding: 12px 16px;"],
      [".evidence > summary", "cursor: pointer; font-weight: 600; color: var(--navy);"],
    ]);
  });

  it("the panel's styles live under .recorded-evidence", () => {
    const [base] = startsWith("recorded-evidence");
    expect(base).toEqual([
      ".recorded-evidence",
      "margin-top: 28px; border: 1px solid #dde4ec; border-radius: 12px; background: var(--mist); padding: 20px clamp(16px, 3vw, 28px);",
    ]);
    expect(startsWith("recorded-evidence").length).toBe(10);
  });
});
