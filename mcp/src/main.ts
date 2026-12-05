// Entry point: the Bursar MCP server over stdio (spec 33, D5: no HTTP, no hosted service).
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { handlersFromEnvironment } from "./handlers.js";
import { createServer } from "./server.js";

const server = createServer(await handlersFromEnvironment(process.env));
await server.connect(new StdioServerTransport());
