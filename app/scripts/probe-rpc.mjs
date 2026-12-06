// Read-only probe of the candidate public Base RPC endpoints (spec 11.4): CORS answer for a browser
// origin, eth_chainId, and eth_getLogs over a 1,000-block range (the inspector's default, #9.7). Sends no transaction and no key.
// Usage: node app/scripts/probe-rpc.mjs [origin] [url ...]
const origin = process.argv[2] ?? "https://bursar.vercel.app";
const urls = process.argv.length > 3 ? process.argv.slice(3) : ["https://base-rpc.publicnode.com", "https://base.gateway.tenderly.co"];
const ROLES_MASTERCOPY = "0xF2964CE6D0B8C0a2A4A9a1FcB7Bf8B4c4d0083D5";
async function call(url, method, params) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  return { status: r.status, cors: r.headers.get("access-control-allow-origin"), result: j.result, error: j.error };
}
for (const url of urls) {
  try {
    const pre = await fetch(url, { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type" } });
    const chain = await call(url, "eth_chainId", []);
    const head = BigInt((await call(url, "eth_blockNumber", [])).result);
    const t = Date.now();
    const logs = await call(url, "eth_getLogs", [{ fromBlock: `0x${(head - 999n).toString(16)}`, toBlock: `0x${head.toString(16)}`, address: ROLES_MASTERCOPY }]);
    console.log(JSON.stringify({ url, preflight: pre.status, preflightAllowOrigin: pre.headers.get("access-control-allow-origin"), chainId: chain.result, allowOrigin: chain.cors, getLogs1000: logs.error ? `error: ${logs.error.message}` : `ok, ${logs.result.length} logs, ${Date.now() - t} ms` }));
  } catch (e) {
    console.log(JSON.stringify({ url, failed: String(e) }));
  }
}
