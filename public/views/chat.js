// Chat: full-page assistant + session rail. Shares state/stream with the widget.
import { mountChat } from "../app.js";

export async function render() {
  return `<div class="chat-wrap"><aside class="chat-rail" id="chatRail"></aside><div class="chat-page" id="chatPage"></div></div>`;
}

export function mount(root, param) {
  mountChat(root, param);
}
