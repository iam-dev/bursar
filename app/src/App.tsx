import { EXAMPLE } from "./recorded.js";

// 11.1 placeholder: proves the static build shows a recorded inspection with no RPC. Replaced by the
// full screen in 11.3.
export function App() {
  return (
    <main>
      <h1>Bursar</h1>
      <p>Recorded local-fork evidence · not a live read</p>
      <p data-testid="config-result">{EXAMPLE.result.result}</p>
    </main>
  );
}
