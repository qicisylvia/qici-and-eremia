import fs from "node:fs";

const modulePath = fs.existsSync(new URL("./src/password.js", import.meta.url))
  ? "./src/password.js"
  : "./password.js";
const { hashPassword } = await import(modulePath);

const password = process.argv[2];
if (!password) {
  console.error('Usage: npm run hash-password -- "your strong password"');
  process.exit(1);
}
console.log(hashPassword(password));
