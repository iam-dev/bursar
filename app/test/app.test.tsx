import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../src/App.js";

afterEach(cleanup);

describe("screen with recorded evidence (no RPC)", () => {
  it("Load example shows the recorded demo: label, plain summary, three separate cards", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Load example" }));
    expect(screen.getByTestId("recorded-banner").textContent).toContain("Recorded local-fork evidence, not a live read.");
    expect(screen.getByTestId("source").textContent).toBe("Recorded local-fork evidence · not a live read");
    expect(screen.getByTestId("summary").textContent).toContain("may swap WETH for USDC");
    expect(screen.getByTestId("card-configuration-label").textContent).toBe("Matches preset");
    expect(screen.getByTestId("card-execution-label").textContent).toBe("Not evaluated");
    expect(screen.getByTestId("card-overall-label").textContent).toBe("Not verified");
    expect(within(screen.getByTestId("card-overall")).getByText("no execution-test evidence")).toBeTruthy();
  });
  it("mismatch and unknown cases show their own state and describe nothing as authorized", () => {
    render(<App />);
    fireEvent.click(screen.getByTestId("example-above-budget"));
    expect(screen.getByTestId("card-configuration").dataset.tone).toBe("mismatch");
    expect(screen.getByTestId("summary").textContent).toContain("not established");
    fireEvent.click(screen.getByTestId("example-periodic"));
    expect(screen.getByTestId("card-configuration-label").textContent).toBe("Unknown");
    expect(screen.getByTestId("summary").textContent).not.toContain("may swap");
  });
  it("the evidence expand lists the checks, the scope of the claim and the raw output", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Load example" }));
    const ev = screen.getByTestId("evidence");
    expect(ev.textContent).toContain("14 checks");
    expect(ev.textContent).toContain("Scope of the claim");
    expect(ev.textContent).toContain("Raw inspector output (schema v1)");
  });
  it("R3: the recorded designation is visible without opening the evidence", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Load example" }));
    for (const el of [screen.getByTestId("recorded-banner"), screen.getByTestId("source"), screen.getByTestId("card-configuration")]) expect(el.closest("details")).toBeNull();
    expect(screen.getByTestId("card-configuration").textContent).toContain("Recorded on a local fork: not the current permissions of any public Safe.");
  });
  it("the page avoids assurance wording", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Load example" }));
    const text = document.body.textContent!.toLowerCase();
    for (const w of ["secure", "guaranteed", "maximum loss", "is safe"]) expect(text).not.toContain(w);
  });
});
