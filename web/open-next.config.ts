// OpenNext adapter config for Cloudflare Workers. No incremental cache override: pages are
// static or client-rendered, and app data lives in D1, so the R2 cache is not needed.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig({});
