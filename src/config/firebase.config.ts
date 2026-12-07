import { initializeApp, cert, getApps, getApp } from "firebase-admin/app";
import { readFileSync } from "node:fs";
import path from "node:path";

const serviceAccount = JSON.parse(
  readFileSync(path.resolve(process.cwd(), "serviceAccount.json"), "utf8")
);

const app = getApps().length
  ? getApp()
  : initializeApp({ credential: cert(serviceAccount) });

export default app;