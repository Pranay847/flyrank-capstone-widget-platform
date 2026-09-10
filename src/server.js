import http from "node:http";
import fs from "node:fs";
import { createApplication } from "./app.js";
import { loadConfig } from "./config.js";
import { seedDemo } from "./seed.js";

const config = loadConfig();
const app = createApplication({ config });
const seeded = seedDemo(app.db, config);
app.worker.start();

app.server.listen(config.port, "0.0.0.0", () => {
  console.log("Widget platform running on " + config.publicBaseUrl);
  console.log("Demo widget: " + seeded.widgetA.id);
});

if (process.argv.includes("--demo")) {
  const page = fs.readFileSync(new URL("../public/customer-site.html", import.meta.url), "utf8");
  const demo = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(page.replaceAll("http://localhost:3000", config.publicBaseUrl));
  });
  demo.listen(4000, "0.0.0.0", () => {
    console.log("Second-origin customer site running on http://localhost:4000");
  });
}
