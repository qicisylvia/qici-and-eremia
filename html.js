function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

export function authorizationPage(request, error = null) {
  const hidden = [...request.params.entries()]
    .map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`)
    .join("");
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>允许 Claude 进入小窝</title>
<style>
body{font-family:system-ui,sans-serif;background:#f5efe9;color:#352d2a;display:grid;place-items:center;min-height:100vh;margin:0}
main{max-width:440px;background:#fffaf5;padding:32px;border-radius:20px;box-shadow:0 12px 40px #6b4b3b22}
input,button{box-sizing:border-box;width:100%;padding:12px;margin-top:12px;border-radius:10px;border:1px solid #d8c7bd}
button{background:#b86656;color:white;border:0;font-weight:700;cursor:pointer}.error{color:#a52b2b}
</style><main><h1>允许 Claude 进入小窝？</h1>
<p>连接器：<strong>${escapeHtml(request.clientName)}</strong></p>
<p>授权后，它会以固定住户 Claude 的身份访问共同生活记录。</p>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ""}
<form method="post" action="/authorize">${hidden}
<label>Human 密码<input name="password" type="password" required autocomplete="current-password"></label>
<button type="submit">允许连接</button></form></main></html>`;
}
