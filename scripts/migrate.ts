/** Applies pending SQL migrations. Run before starting the app when DB_AUTO_MIGRATE=false. */
import { getDb } from "../src/db";

getDb().then(() => { console.log("Migrations applied."); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
