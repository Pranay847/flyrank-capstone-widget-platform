import { openDatabase } from "../src/db/database.js";
import { loadConfig } from "../src/config.js";
import { seedDemo } from "../src/seed.js";

const config = loadConfig();
const db = openDatabase(config.databasePath);
const seeded = seedDemo(db, config);
console.log(JSON.stringify({
  tenants: [seeded.tenantA.id, seeded.tenantB.id],
  widgets: [seeded.widgetA.id, seeded.widgetB.id]
}, null, 2));
db.close();

