const savePrompt = document.getElementById("savePrompt") as HTMLDialogElement;
const savePromptMsg = document.getElementById("savePromptMsg")!;
const errorBox = document.getElementById("errorBox") as HTMLDialogElement;
const errorMsg = document.getElementById("errorMsg")!;

export function askSave(name: string): Promise<"save" | "discard" | "cancel"> {
  savePromptMsg.textContent = `Do you want to save changes to ${name}?`;
  savePrompt.showModal();
  return new Promise((resolve) => {
    const done = (result: "save" | "discard" | "cancel") => {
      savePrompt.close();
      resolve(result);
    };
    document.getElementById("btnSave")!.onclick = () => done("save");
    document.getElementById("btnDiscard")!.onclick = () => done("discard");
    document.getElementById("btnCancel")!.onclick = () => done("cancel");
    savePrompt.oncancel = (e) => {
      e.preventDefault();
      done("cancel");
    };
  });
}

export function showError(message: string): void {
  errorMsg.textContent = message;
  errorBox.showModal();
  document.getElementById("btnErrOk")!.onclick = () => errorBox.close();
}

/**
 * Yes/no prompt. Resolves true on OK, false on Cancel or Esc.
 * Elements are resolved per call so the module stays importable without the
 * markup present.
 */
export function confirmBox(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    const dlg = document.getElementById("confirmBox") as HTMLDialogElement;
    document.getElementById("confirmBoxText")!.textContent = message;
    const done = (value: boolean) => {
      dlg.close();
      resolve(value);
    };
    document.getElementById("btnConfirmOk")!.onclick = () => done(true);
    document.getElementById("btnConfirmCancel")!.onclick = () => done(false);
    dlg.oncancel = (e) => {
      e.preventDefault();
      done(false);
    };
    dlg.showModal();
  });
}