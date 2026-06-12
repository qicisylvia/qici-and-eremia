const TOOLS = [
  {
    name: "auth_probe_report",
    description: "Report which authentication channel reached this MCP endpoint.",
    inputSchema: { type: "object", properties: {} },
  },
];

function result(id, value) {
  return { jsonrpc: "2.0", id, result: value };
}

function error(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function toolText(value) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

export function handleRpc(message, observation) {
  const { id, method, params = {} } = message || {};
  if (method === "initialize") {
    return result(id, {
      protocolVersion: "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "shared-nest-auth-probe", version: "0.1.0" },
    });
  }
  if (method === "notifications/initialized") return null;
  if (method === "ping") return result(id, {});
  if (method === "tools/list") return result(id, { tools: TOOLS });
  if (method === "resources/list") return result(id, { resources: [] });
  if (method === "prompts/list") return result(id, { prompts: [] });
  if (method === "tools/call" && params.name === "auth_probe_report") {
    return result(id, toolText({
      accepted: true,
      authMode: observation.authMode,
      credentialSource: observation.credentialSource,
      requestMethod: observation.httpMethod,
      observationId: observation.id,
    }));
  }
  return error(id, -32601, "Method not found");
}
