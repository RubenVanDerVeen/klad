export interface ChatUi {
  appendUser(text: string): void;
  beginAssistant(): HTMLElement;
  appendAssistantText(el: HTMLElement, full: string): void;
  endAssistant(el: HTMLElement, full: string): void;
  addToolRow(name: string, detail: string, isError?: boolean): void;
  addError(message: string): void;
  addNotice(message: string): void;
  clear(): void;
}

export function createChatUi(container: HTMLElement, renderMd: (t: string) => string): ChatUi {
  const throttleMs = 50; // streaming re-render interval; endAssistant always renders the final text
  let lastRender = 0;

  const scrollDown = () => {
    container.scrollTop = container.scrollHeight;
  };

  const bubble = (cls: string): HTMLElement => {
    const div = document.createElement("div");
    div.className = "assistant-msg " + cls;
    container.appendChild(div);
    scrollDown();
    return div;
  };

  return {
    appendUser(text) {
      const el = bubble("user");
      el.textContent = text;
    },
    beginAssistant() {
      const el = bubble("assistant");
      lastRender = 0;
      return el;
    },
    appendAssistantText(el, full) {
      const now = Date.now();
      if (now - lastRender < throttleMs) return;
      lastRender = now;
      el.innerHTML = renderMd(full);
      scrollDown();
    },
    endAssistant(el, full) {
      el.innerHTML = renderMd(full);
      scrollDown();
    },
    addToolRow(name, detail, isError) {
      const row = document.createElement("details");
      row.className = "assistant-tool" + (isError ? " is-error" : "");
      const summary = document.createElement("summary");
      summary.textContent = (isError ? "✗ " : "✓ ") + name;
      const body = document.createElement("div");
      body.textContent = detail.slice(0, 2000);
      row.append(summary, body);
      container.appendChild(row);
      scrollDown();
    },
    addError(message) {
      const el = document.createElement("div");
      el.className = "assistant-error";
      el.textContent = message;
      container.appendChild(el);
      scrollDown();
    },
    addNotice(message) {
      const el = document.createElement("div");
      el.className = "assistant-notice";
      el.textContent = message;
      container.appendChild(el);
      scrollDown();
    },
    clear() {
      container.replaceChildren();
    },
  };
}
