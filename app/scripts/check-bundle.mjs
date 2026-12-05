// 11.7: the public bundle must not contain a loopback URL, the development hook, a privileged RPC
// provider or the name of a secret. Run after `npm run build`.
import { readdirSync, readFileSync } from "node:fs";
const dir = new URL("../dist/assets/", import.meta.url);
const FORBIDDEN = [/127\.0\.0\.1/, /localhost/i, /__BURSAR_DEV__/, /alchemy/i, /infura/i, /quiknode|quicknode/i, /BASE_RPC_URL/, /PRIVATE_KEY/i];
let bad = 0;
for (const f of readdirSync(dir)) {
  const text = readFileSync(new URL(f, dir), "utf8");
  for (const re of FORBIDDEN)
    if (re.test(text)) {
      console.error(`${f}: contains ${re}`);
      bad++;
    }
}
if (bad) process.exit(1);
console.log("bundle check passed: no loopback URL, development hook, privileged provider or secret name");
