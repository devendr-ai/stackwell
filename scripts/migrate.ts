/** Applies pending SQL migrations. Run before starting the app when DB_AUTO_MIGRATE=false. */
import { getDb } from "../src/db";

process.env.STACKWELL_MIGRATE = "1";

getDb().then(() => { console.log("Migrations applied."); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
