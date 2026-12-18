// Serverless entry (e.g. a Vercel Node.js function). Plain web-standard `fetch` handler with no
// host-specific imports, so the same code runs on any platform that accepts one.
// `vercel.json` rewrites every path here; the Hono app does the routing.
import { buildApp } from '../src/runtime';

const app = buildApp();

export default {
  fetch(request: Request) {
    return app.fetch(request);
  },
};
