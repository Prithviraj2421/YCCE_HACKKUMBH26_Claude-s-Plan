// Builds the sandboxed iframe document. The iframe runs with sandbox="allow-scripts"
// (opaque origin, no allow-same-origin). A strict CSP blocks all network except the
// trusted runtime files served by the host origin.

export function buildSrcdoc(opts: { origin: string; sessionId: string; instanceId: string; bundle: string; theme?: "dark" | "light" }) {
  const { origin, sessionId, instanceId } = opts;
  // inline the trusted runtime bundle; neutralise any closing-tag sequences inside it
  const bundle = opts.bundle.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  const csp = [
    "default-src 'none'",
    "script-src 'unsafe-inline' 'unsafe-eval'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "font-src data:",
    "connect-src 'none'",
    "worker-src blob:",
    "form-action 'none'",
  ].join("; ");
  const boot = `
(function(){
  var BOOT = window.__NL_BOOT__ = { sessionId: ${JSON.stringify(sessionId)}, instanceId: ${JSON.stringify(instanceId)}, theme: ${JSON.stringify(opts.theme ?? "dark")}, hostOrigin: ${JSON.stringify(origin)} };
  var seq = 0, handler = null, errHandler = null, queue = [], sent = 0, windowStart = Date.now();
  function id(){ return BOOT.instanceId.slice(0,6) + '-' + (++seq).toString(36) + '-' + Math.random().toString(36).slice(2,6); }
  function post(type, data){
    var now = Date.now();
    if (now - windowStart > 1000) { windowStart = now; sent = 0; }
    if (++sent > 400 && type !== 'runtime-error' && type !== 'heartbeat') return null; // flood guard
    var ev = Object.assign({ __lab: 1, type: type, eventId: id(), sessionId: BOOT.sessionId, instanceId: BOOT.instanceId, ts: Date.now() }, data || {});
    try { parent.postMessage(JSON.parse(JSON.stringify(ev)), BOOT.hostOrigin); }
    catch (e) { parent.postMessage({ __lab: 1, type: 'log', eventId: id(), sessionId: BOOT.sessionId, instanceId: BOOT.instanceId, ts: Date.now(), payload: 'unserializable telemetry: ' + type }, BOOT.hostOrigin); }
    return ev.eventId;
  }
  window.__LAB_BRIDGE__ = {
    post: post,
    emitState: function(key, value){ return post('state-changed', { origin: 'runtime', key: String(key), value: value }); },
    setHandler: function(fn){ handler = fn; var q = queue; queue = []; q.forEach(function(c){ fn(c); }); },
    setErrorHandler: function(fn){ errHandler = fn; }
  };
  window.addEventListener('message', function(e){
    if (e.source !== parent) return;
    var c = e.data;
    if (!c || c.__lab !== 1 || c.sessionId !== BOOT.sessionId || typeof c.cmd !== 'string') return;
    if (handler) handler(c); else queue.push(c);
  });
  function report(err, stage){
    if (errHandler) return errHandler(err, stage);
    var e = err instanceof Error ? err : new Error(String(err && err.message || err));
    post('runtime-error', { payload: { message: String(e.message), stack: String(e.stack || ''), stage: stage } });
  }
  window.onerror = function(msg, src, line, col, err){ report(err || new Error(String(msg) + ' @' + line + ':' + col), 'async'); return true; };
  window.addEventListener('unhandledrejection', function(e){ report(e.reason, 'async'); e.preventDefault(); });
  // network APIs are blocked by CSP; also remove the obvious handles
  try { window.fetch = function(){ return Promise.reject(new Error('network disabled in Axiom sandbox')); }; window.XMLHttpRequest = undefined; window.WebSocket = undefined; } catch(e) {}
})();`;
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<script>${boot}</script>
<style>
:root{color-scheme:light}
html,body{margin:0;height:100%;background:#07090F;color:#E8EDF5;font:12px/1.4 Inter,ui-sans-serif,system-ui,sans-serif;overflow:hidden}
#stage{position:absolute;inset:0}
.layer{position:absolute;inset:0;width:100%;height:100%;display:block}
.layer.labels{pointer-events:none}
.layer.overlay{pointer-events:none}
#stage.has3d .layer:not(.gl){pointer-events:none}
.lbl{font:11px ui-monospace,'JetBrains Mono',monospace;color:#E8EDF5;background:rgba(13,17,26,.78);border:1px solid #263244;padding:2px 6px;border-radius:4px;white-space:nowrap}
.lbl.accent{border-color:#58E5FF;color:#58E5FF}
#toolbar{position:absolute;left:12px;top:12px;display:flex;flex-wrap:wrap;gap:6px;max-width:60%;z-index:5}
#toolbar button{font:11px ui-monospace,monospace;color:#cfe9ff;background:rgba(16,23,34,.85);border:1px solid #263244;border-radius:6px;padding:5px 9px;cursor:pointer}
#toolbar button:hover{border-color:#58E5FF}
#toolbar button.tog.on{border-color:#FFB454;color:#FFB454}
#hud{position:absolute;left:12px;bottom:12px;display:flex;flex-direction:column;gap:4px;z-index:5}
.ro{font:11px ui-monospace,monospace;background:rgba(13,17,26,.8);border:1px solid #263244;border-radius:6px;padding:4px 8px;display:flex;gap:8px}
.ro span{color:#8b98ad}.ro b{color:#58E5FF;font-weight:600}.ro em{color:#8b98ad;font-style:normal}
#dock{position:absolute;right:12px;top:12px;width:min(300px,38%);display:flex;flex-direction:column;gap:8px;z-index:5;max-height:calc(100% - 24px);overflow:auto}
.plot{background:rgba(13,17,26,.84);border:1px solid #263244;border-radius:8px;padding:6px 8px;backdrop-filter:blur(6px)}
.ph{display:flex;justify-content:space-between;gap:6px;font:10px ui-monospace,monospace;color:#8b98ad;margin-bottom:2px}
.pt{color:#E8EDF5;font-weight:600;text-transform:uppercase;letter-spacing:.06em}
.pv i{font-style:normal;margin:0 2px 0 6px}
.plot canvas{width:100%;height:110px;display:block}
body.light{background:#F3F6FA;color:#0E1525}
body.light .lbl{color:#0E1525;background:rgba(255,255,255,.88);border-color:#C3CCD8}
body.light .lbl.accent{border-color:#0891B2;color:#0891B2}
body.light #toolbar button{color:#0E1525;background:rgba(255,255,255,.9);border-color:#C3CCD8}
body.light #toolbar button.tog.on{border-color:#C77700;color:#C77700}
body.light .ro,body.light .plot{background:rgba(255,255,255,.9);border-color:#C3CCD8}
body.light .ro span,body.light .ro em,body.light .ph{color:#55627A}
body.light .ro b{color:#0891B2}
body.light .pt{color:#0E1525}
</style></head><body class="${opts.theme === "light" ? "light" : ""}"><div id="stage"></div><div id="toolbar"></div><div id="hud"></div><div id="dock"></div>
<script>try{${bundle}}catch(e){__LAB_BRIDGE__.post('runtime-error',{payload:{message:'runtime kernel failed to start: '+e.message,stack:String(e.stack||''),stage:'init'}})}</script>
</body></html>`;
}
