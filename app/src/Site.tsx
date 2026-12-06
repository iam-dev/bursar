// #55: hash routing between the front page (/) and the unchanged inspector (#/inspect). Hash routes
// work on any static host: opening, refreshing or sharing #/inspect needs no server rewrite (F2).
import { useEffect, useState } from "react";
import { App } from "./App.js";
import { EXAMPLE_HASH, INSPECT_HASH, Landing } from "./Landing.js";
import type { Runner } from "./outcome.js";
import { EXAMPLE } from "./recorded.js";

export type Route = "home" | "inspect" | "example";

export function routeOf(hash: string): Route {
  if (hash === EXAMPLE_HASH) return "example";
  if (hash === INSPECT_HASH || hash.startsWith(`${INSPECT_HASH}/`) || hash.startsWith(`${INSPECT_HASH}?`)) return "inspect";
  return "home";
}

export function Site({ runner, liveLabel }: { runner?: Runner; liveLabel?: string }) {
  const [route, setRoute] = useState<Route>(() => routeOf(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(routeOf(window.location.hash));
      window.scrollTo?.(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  if (route === "home") return <Landing />;
  // A new key per route remounts the inspector, so #/inspect/example always opens with the example.
  return <App key={route} runner={runner} liveLabel={liveLabel} start={route === "example" ? EXAMPLE : undefined} />;
}
