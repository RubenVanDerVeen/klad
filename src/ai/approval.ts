import { lineDiff, toUnifiedHunks } from "./diff";

export interface EditRequest {
  path: string;
  oldText: string;
  newText: string;
  isNewFile: boolean;
}

/** Show the edit-approval dialog. Resolves true when the user approves. */
export function showEditApproval(edit: EditRequest): Promise<boolean> {
  return new Promise((resolve) => {
    const dlg = document.getElementById("aiEditDialog") as HTMLDialogElement;
    const title = document.getElementById("aiEditTitle") as HTMLElement;
    const path = document.getElementById("aiEditPath") as HTMLElement;
    const diff = document.getElementById("aiEditDiff") as HTMLElement;
    const approve = document.getElementById("aiEditApprove") as HTMLButtonElement;
    const reject = document.getElementById("aiEditReject") as HTMLButtonElement;

    title.textContent = edit.isNewFile ? "Create file?" : "Apply edit?";
    path.textContent = edit.path;
    diff.replaceChildren(...renderDiff(edit.oldText, edit.newText));

    let decided = false;
    const done = (v: boolean) => {
      if (!decided) {
        decided = true;
        resolve(v);
      }
    };
    approve.onclick = () => {
      done(true);
      dlg.close();
    };
    reject.onclick = () => {
      done(false);
      dlg.close();
    };
    dlg.oncancel = () => done(false);
    dlg.showModal();
  });
}

function renderDiff(oldText: string, newText: string): Node[] {
  const hunks = toUnifiedHunks(lineDiff(oldText, newText), 3);
  const out: Node[] = [];
  for (const hunk of hunks) {
    const pre = document.createElement("pre");
    for (const l of hunk) {
      const div = document.createElement("div");
      div.className = "diff-" + l.kind;
      div.textContent = (l.kind === "add" ? "+" : l.kind === "del" ? "-" : " ") + l.text;
      pre.appendChild(div);
    }
    out.push(pre);
  }
  if (out.length === 0) {
    const pre = document.createElement("pre");
    pre.textContent = "(no changes)";
    out.push(pre);
  }
  return out;
}
