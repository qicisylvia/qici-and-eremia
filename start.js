import fs from "node:fs";

const modulePath = fs.existsSync(new URL("./src/server.js", import.meta.url))
  ? "./src/server.js"
  : "./server.js";
const { start } = await import(modulePath);
start();
