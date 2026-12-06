// #57.3: the live hero's wrapper: poster first, the scene module only with WebGL, fallbacks, pause,
// reduced motion and disposal on unmount. The scene module is mocked (jsdom has no WebGL).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const setPaused = vi.fn();
const dispose = vi.fn();
const probeReleased = vi.fn();
const createHero = vi.fn((_stage: HTMLElement, _o: { still: boolean; onFail(): void }) => ({ setPaused, dispose }));
vi.mock("../src/hero/scene.js", () => ({ createHero: (s: HTMLElement, o: { still: boolean; onFail(): void }) => createHero(s, o) }));

import { Hero3D } from "../src/hero/Hero3D.js";

const FALLBACK = <p data-testid="fallback">video hero</p>;
const view = () => render(<Hero3D poster="/hero/hero-poster.jpg" label="Animation based on recorded local-fork evidence" fallback={FALLBACK} />);
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

function withWebgl() {
  vi.stubGlobal("WebGLRenderingContext", function WebGLRenderingContext() {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ getExtension: () => ({ loseContext: probeReleased }) } as unknown as RenderingContext);
}

beforeEach(() => {
  createHero.mockClear();
  setPaused.mockClear();
  dispose.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("live hero wrapper", () => {
  it("without WebGL shows the existing hero and never loads the scene", async () => {
    view();
    await flush();
    expect(screen.getByTestId("fallback")).toBeTruthy();
    expect(createHero).not.toHaveBeenCalled();
  });

  it("paints the poster first, then starts the scene with a pause control", async () => {
    withWebgl();
    view();
    expect(screen.getByTestId("hero-3d-poster")).toBeTruthy();
    await flush();
    expect(createHero).toHaveBeenCalledTimes(1);
    expect(createHero.mock.calls[0]![1].still).toBe(false);
    expect(probeReleased).toHaveBeenCalled(); // the capability probe's context is released (review P2)
    expect(screen.queryByTestId("hero-3d-poster")).toBeNull();
    expect(screen.getByTestId("hero-label").textContent).toContain("recorded local-fork evidence");
    fireEvent.click(screen.getByTestId("hero-toggle"));
    expect(screen.getByTestId("hero-toggle").textContent).toBe("Play animation");
    expect(setPaused).toHaveBeenLastCalledWith(true);
  });

  it("under reduced motion asks for the still final frame and offers no toggle", async () => {
    withWebgl();
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    view();
    await flush();
    expect(createHero.mock.calls[0]![1].still).toBe(true);
    expect(screen.queryByTestId("hero-toggle")).toBeNull();
  });

  it("disposes the scene on unmount", async () => {
    withWebgl();
    const { unmount } = view();
    await flush();
    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("falls back when the scene fails to start or loses its context", async () => {
    withWebgl();
    createHero.mockImplementationOnce(() => { throw new Error("no context"); });
    view();
    await flush();
    expect(screen.getByTestId("fallback")).toBeTruthy();
    cleanup();
    view();
    await flush();
    act(() => createHero.mock.calls.at(-1)![1].onFail());
    expect(screen.getByTestId("fallback")).toBeTruthy();
  });
});
