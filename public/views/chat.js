// Chat: full-page assistant surface. Shares state, history, model pick, and any
// in-flight stream with the floating widget (both render through app.js mountChat).
import { ui, mountChat } from "../app.js";

export async function render() {
  return `${ui.page("Chat", "Ask about anything omp-lb sees — quota, cost, sessions, models. Live data, read-only.")}
    <div class="chat-page" id="chatPage"></div>`;
}

export function mount(root) {
  mountChat(root.querySelector("#chatPage"));
}
