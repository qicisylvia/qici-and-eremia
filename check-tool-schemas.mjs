import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./mcp.js", import.meta.url), "utf8");
const marker = "const TOOLS = ";
const start = source.indexOf(marker);
const end = source.indexOf("\n];", start);

if (start < 0 || end < 0) throw new Error("Could not locate TOOLS in mcp.js");

const literal = source.slice(start + marker.length, end + 2);
const tools = vm.runInNewContext(`(${literal})`, {
  PRESET_TAGS: ["日常对话", "哲学讨论", "NSFW", "重要的里程碑", "情绪记录"],
  PIGGY_CATEGORIES: ["零花钱", "礼物", "食物", "娱乐", "学习", "其他"],
  TAG_ARRAY_SCHEMA: { type: "array", items: { type: "string" } },
});
const invalid = tools.filter((tool) => {
  const schema = tool.inputSchema || {};
  const required = schema.required;
  return !Array.isArray(required)
    || required.length === 0
    || required.some((name) => !Object.hasOwn(schema.properties || {}, name));
});

if (invalid.length) {
  throw new Error(`MCP tools can still emit empty arguments: ${invalid.map((tool) => tool.name).join(", ")}`);
}

console.log(`Checked ${tools.length} tools: every tool requires at least one declared argument.`);
