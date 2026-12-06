// #55: front page, hash routing to the unchanged inspector, hero fallbacks. Under jsdom there is no
// WebGL, so the #57 live hero falls back to the #55 video hero tested here.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_VIDEO_URL, HERO_LABEL } from "../src/Landing.js";
import { Site, routeOf } from "../src/Site.js";

const go = (hash: string) =>
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

beforeEach(() => {
  window.location.hash = "";
  window.scrollTo = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  HTMLMediaElement.prototype.pause = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("routes", () => {
  it("maps hashes to routes", () => {
    expect(routeOf("")).toBe("home");
    expect(routeOf("#/")).toBe("home");
    expect(routeOf("#/inspect")).toBe("inspect");
    expect(routeOf("#/inspect/example")).toBe("example");
    expect(routeOf("#/other")).toBe("home");
  });
});

describe("front page", () => {
  it("renders at / with the primary CTA, the evidence label and Inspect · Test · Verify", () => {
    render(<Site />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Verify before you delegate.");
    expect(screen.getByTestId("cta-explore").getAttribute("href")).toBe("#/inspect/example");
    expect(screen.getByTestId("hero-label").textContent).toBe(HERO_LABEL);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Recorded execution evidence", "Inspect", "Test", "Verify"]);
    expect(screen.getByTestId("cta-explore").textContent).toBe("Explore the recorded demo →");
    expect(screen.getByTestId("cta-evidence").getAttribute("href")).toMatch(/\/blob\/[0-9a-f]{40}\/mcp\/evidence\/agent-transcript-d65a7e4\.json$/);
    expect(screen.queryByLabelText("Safe address")).toBeNull();
  });

  it("links Watch the demo to the submission's ETHGlobal showcase page (#21, F4)", () => {
    expect(DEMO_VIDEO_URL).toBe("https://ethglobal.com/showcase/bursar-cidd4");
    render(<Site />);
    const cta = screen.getByTestId("cta-video");
    expect(cta.getAttribute("href")).toBe("https://ethglobal.com/showcase/bursar-cidd4");
    expect(cta.textContent).toBe("Watch the demo");
  });

  it("plays a muted inline loop with a pause control", () => {
    render(<Site />);
    const v = screen.getByTestId("hero-video") as HTMLVideoElement;
    expect(v.muted).toBe(true);
    expect(v.loop).toBe(true);
    expect(v.hasAttribute("playsinline")).toBe(true);
    expect(v.getAttribute("poster")).toContain("hero-poster.jpg");
    fireEvent.click(screen.getByTestId("hero-toggle"));
    expect(screen.getByTestId("hero-toggle").textContent).toBe("Play animation");
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it("shows only the poster under prefers-reduced-motion", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    render(<Site />);
    expect(screen.queryByTestId("hero-video")).toBeNull();
    expect(screen.getByTestId("hero-poster")).toBeTruthy();
  });

  it("falls back to the poster when no video format plays", () => {
    render(<Site />);
    const sources = screen.getByTestId("hero-video").querySelectorAll("source");
    fireEvent.error(sources[sources.length - 1]!);
    expect(screen.getByTestId("hero-poster")).toBeTruthy();
    expect(screen.getByTestId("cta-explore")).toBeTruthy();
  });
});

describe("inspector routes (F2)", () => {
  it("opens the inspector directly at #/inspect, unchanged and idle", () => {
    window.location.hash = "#/inspect";
    render(<Site />);
    expect(screen.getByLabelText(/Safe address/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Load example" })).toBeTruthy();
    expect(screen.queryByTestId("card-overall-label")).toBeNull();
  });

  it("the CTA route opens the inspector with the recorded example shown", () => {
    window.location.hash = "#/inspect/example";
    render(<Site />);
    expect(screen.getByTestId("level").textContent).toContain("Recorded local-fork evidence");
    expect(screen.getByTestId("card-overall-label").textContent).toBe("Verified within scope");
    expect(screen.getByTestId("card-overall-qualifier").textContent).toBe("At the recorded local-fork block only");
  });

  it("navigates front page → inspector → back to the front page", () => {
    render(<Site />);
    go("#/inspect/example");
    expect(screen.getByTestId("card-overall-label")).toBeTruthy();
    go("#/");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Verify before you delegate.");
  });
});
