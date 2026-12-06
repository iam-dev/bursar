// #16.1: wording check (CLAUDE.md wording rules; spec docs/specs/16-polish-pass.md, F1).
// Fails on a prohibited claim ("safe" as a claim, "secure", "guaranteed", "maximum loss") in the text
// users and agents read: the rendered front page and inspector, prose string literals in app/src,
// and the MCP tool texts. Allowed: the product name "Safe" (capitalized), identifiers, and a
// limitation stated with a negation earlier in the same sentence ("does not certify wallet
// security", "not a guarantee"). Established terms such as "Verified within scope" are not checked.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Site } from "../src/Site.js";

const PROHIBITED = [/\bsafe(ly|ty)?\b/g, /\bsecur(e|ed|ely|ity)\b/gi, /\bguarantee(s|d)?\b/gi, /\bmaximum loss\b/gi];
const NEGATION = /\b(not|never|no|without|nor)\b/i;

/** Each prohibited word in `text`, unless a negation precedes it in the same sentence. */
export function claims(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?:;])\s+|\n+/)) {
    for (const re of PROHIBITED) {
      for (const m of sentence.matchAll(re)) {
        if (!NEGATION.test(sentence.slice(0, m.index))) out.push(sentence.trim());
      }
    }
  }
  return out;
}

/** Prose string literals (two or more words) in a source file: user-facing text, not identifiers. */
function proseLiterals(file: string): string[] {
  const src = readFileSync(file, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
  const lits = [...src.matchAll(/"([^"\n]*)"|`([^`]*)`|>([^<>{}\n]+)</g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
  return lits.filter((s) => /[A-Za-z]+\s+[A-Za-z]+/.test(s));
}

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [],
  );

describe("claims()", () => {
  it("flags prohibited claims and allows names and negated limitations", () => {
    expect(claims("Your funds are safe.")).toHaveLength(1);
    expect(claims("A secure setup.")).toHaveLength(1);
    expect(claims("Losses are guaranteed to stop.")).toHaveLength(1);
    expect(claims("The maximum loss is 0.05 WETH.")).toHaveLength(1);
    expect(claims("The Safe holds the funds.")).toEqual([]);
    expect(claims("Bursar does not certify wallet security or protect against trading losses.")).toEqual([]);
    expect(claims("This is not a guarantee.")).toEqual([]);
    expect(claims("Verified within scope")).toEqual([]);
  });
});

describe("rendered screens", () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
    HTMLMediaElement.prototype.pause = vi.fn();
  });
  afterEach(() => {
    cleanup();
    window.location.hash = "";
  });
  for (const hash of ["#/", "#/inspect", "#/inspect/example"]) {
    it(`${hash} has no prohibited claim`, () => {
      window.location.hash = hash;
      const { container } = render(createElement(Site));
      act(() => {
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      // Text inside closed <details> is included: textContent ignores visibility. Raw evidence
      // (JSON in <pre>/<code>) holds identifiers such as "safe", not prose, and is left out.
      const prose = container.cloneNode(true) as HTMLElement;
      for (const el of prose.querySelectorAll("pre, code")) el.remove();
      const text = prose.textContent ?? "";
      expect(text.length).toBeGreaterThan(50);
      expect(claims(text)).toEqual([]);
    });
  }
});

describe("source text", () => {
  const app = files(join(__dirname, "../src"));
  const mcp = files(join(__dirname, "../../mcp/src"));
  it("finds the source files", () => {
    expect(app.length).toBeGreaterThan(5);
    expect(mcp.length).toBeGreaterThan(5);
  });
  for (const [name, list] of [["app/src", app], ["mcp/src", mcp]] as const) {
    it(`${name} prose has no prohibited claim`, () => {
      const hits = list.flatMap((f) => proseLiterals(f).flatMap((s) => claims(s).map((c) => `${f.split("/src/")[1]}: ${c}`)));
      expect(hits).toEqual([]);
    });
  }
  it("index.html has no prohibited claim", () => {
    const html = readFileSync(join(__dirname, "../index.html"), "utf8").replace(/<[^>]+>/g, " ");
    const attrs = [...readFileSync(join(__dirname, "../index.html"), "utf8").matchAll(/content="([^"]*)"/g)].map((m) => m[1] ?? "");
    expect(claims([html, ...attrs].join("\n"))).toEqual([]);
  });
});

describe("control sentences (#16.2)", () => {
  it("capitalizes the recorded cause and ends it with a full stop, without changing its words", async () => {
    const { sentence } = await import("../src/components/Controls.js");
    expect(sentence("rejected by Roles ConditionViolation(AllowanceExceeded)")).toBe("Rejected by Roles ConditionViolation(AllowanceExceeded).");
    expect(sentence("Roles allowed the call and it executed")).toBe("Roles allowed the call and it executed.");
    expect(sentence("Already a sentence.")).toBe("Already a sentence.");
    expect(sentence("")).toBe("");
  });
});
