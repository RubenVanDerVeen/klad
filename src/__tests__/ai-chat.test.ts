// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createChatUi } from "../ai/chat";

function setup() {
  const container = document.createElement("div");
  const renderMd = (t: string) => "<p>" + t.replace(/\*(.+?)\*/g, "<em>$1</em>") + "</p>";
  const ui = createChatUi(container, renderMd);
  return { container, ui };
}

describe("createChatUi", () => {
  it("renders user messages as plain text and assistant messages as markdown", () => {
    const { container, ui } = setup();
    ui.appendUser("hello <b>");
    const el = ui.beginAssistant();
    ui.appendAssistantText(el, "draft");
    ui.endAssistant(el, "final *text*");
    const msgs = container.querySelectorAll(".assistant-msg");
    expect(msgs).toHaveLength(2);
    expect(msgs[0].classList.contains("user")).toBe(true);
    expect(msgs[0].textContent).toBe("hello <b>"); // plain text, not HTML
    expect(msgs[1].innerHTML).toContain("<p>final <em>text</em></p>"); // markdown rendered
  });

  it("tool rows and error bubbles", () => {
    const { container, ui } = setup();
    ui.addToolRow("read_file", "ok", false);
    ui.addToolRow("edit_file", "user rejected this edit", true);
    ui.addError("request failed");
    expect(container.querySelectorAll(".assistant-tool").length).toBe(2);
    expect(container.querySelector(".assistant-tool.is-error")?.textContent).toContain("edit_file");
    expect(container.querySelector(".assistant-error")?.textContent).toContain("request failed");
  });

  it("clear empties the message list", () => {
    const { container, ui } = setup();
    ui.appendUser("x");
    ui.clear();
    expect(container.children.length).toBe(0);
  });
});
