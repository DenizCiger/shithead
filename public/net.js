/* The connection. It opens again by itself, what is said on it is up to app.js. */
let ws = null;

export function send(o) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(o));
}
/** up(): connected, down(): lost, heard(m): a message from the server */
export function connect(on) {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
  ws.onopen = () => on.up();
  ws.onmessage = (e) => on.heard(JSON.parse(e.data));
  ws.onclose = () => {
    on.down();
    setTimeout(() => connect(on), 1500);
  };
}
