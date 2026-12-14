// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({
  // Forward only the args the caller passed: `invoke("list_packages")` must
  // register as a one-arg call, not ("list_packages", undefined).
  invoke: (cmd: string, args?: unknown) =>
    args === undefined ? invokeMock(cmd) : invokeMock(cmd, args),
}));

import { openPackagesDialog } from "../packages";

const onPackagesChangedMock = vi.fn();

const DIALOG_HTML = `
  <dialog id="packageDialog">
    <h3>Typst packages</h3>
    <div id="pkgStatus" class="pkg-status"></div>
    <form id="pkgAddForm" class="pkg-add">
      <input id="pkgUrl" type="text" />
      <input id="pkgNamespace" type="text" value="local" />
      <button type="submit">Add</button>
    </form>
    <button id="pkgPullAll">Pull all</button>
    <div id="pkgTable"></div>
    <button id="pkgClose">Close</button>
  </dialog>
`;

const PACKAGES = [
  {
    namespace: "local",
    name: "hello",
    version: "0.1.0",
    origin: "https://example.com/hello.git",
    description: "Says hello",
  },
  { namespace: "local", name: "plain", version: "0.2.0", origin: null, description: null },
];

function open(): HTMLDialogElement {
  document.body.innerHTML = DIALOG_HTML;
  const dlg = document.getElementById("packageDialog") as HTMLDialogElement;
  // Assign rather than spy, so this works whether or not the test DOM
  // implements <dialog> methods.
  dlg.showModal = () => {};
  dlg.close = () => {};
  openPackagesDialog({ onPackagesChanged: onPackagesChangedMock });
  return dlg;
}

/** Reopen the dialog in the same document: the markup is static, so the
 *  status line keeps whatever the previous session left behind. */
function reopen(): void {
  openPackagesDialog({ onPackagesChanged: onPackagesChangedMock });
}

function status(): string {
  return (document.getElementById("pkgStatus") as HTMLDivElement).textContent ?? "";
}

function rows(): HTMLElement[] {
  return Array.from(document.getElementById("pkgTable")!.children) as HTMLElement[];
}

function submitForm(): void {
  document
    .getElementById("pkgAddForm")!
    .dispatchEvent(new Event("submit", { cancelable: true }));
}

beforeEach(() => {
  invokeMock.mockReset();
  onPackagesChangedMock.mockClear();
});

describe("packages dialog", () => {
  it("renders installed packages and disables pull for non-git rows", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES);
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows()[0].textContent).toContain("@local/hello:0.1.0");
    expect(rows()[0].textContent).toContain("https://example.com/hello.git");
    expect((rows()[0].querySelector(".pkg-pull") as HTMLButtonElement).disabled).toBe(false);
    expect((rows()[1].querySelector(".pkg-pull") as HTMLButtonElement).disabled).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith("list_packages");
  });

  it("shows the unavailable notice for the lite-build marker", async () => {
    invokeMock.mockRejectedValueOnce(
      "typst-preview-unavailable: Typst preview is not available in this build",
    );
    open();
    await vi.waitFor(() => expect(status()).toContain("Typst preview unavailable"));
  });

  it("adds a package from the form and refreshes the preview", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce({
      namespace: "local",
      name: "new",
      version: "0.2.0",
      origin: "https://example.com/new.git",
      description: null,
    }); // add_package
    invokeMock.mockResolvedValueOnce(PACKAGES); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (document.getElementById("pkgUrl") as HTMLInputElement).value =
      "https://example.com/new.git";
    submitForm();

    await vi.waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("add_package", {
        url: "https://example.com/new.git",
        namespace: "local",
      }),
    );
    await vi.waitFor(() => expect(status()).toContain("Added @local/new:0.2.0"));
    expect(onPackagesChangedMock).toHaveBeenCalled();
  });

  it("rejects an invalid namespace before invoking", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES);
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (document.getElementById("pkgUrl") as HTMLInputElement).value = "https://example.com/x.git";
    (document.getElementById("pkgNamespace") as HTMLInputElement).value = "Bad/NS";
    submitForm();

    await vi.waitFor(() => expect(status()).toContain("Invalid namespace"));
    expect(invokeMock).toHaveBeenCalledTimes(1); // only list_packages
  });

  it("surfaces add errors in the status line", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES);
    invokeMock.mockRejectedValueOnce("git not found: No such file or directory");
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (document.getElementById("pkgUrl") as HTMLInputElement).value = "https://example.com/x.git";
    submitForm();

    await vi.waitFor(() => expect(status()).toContain("git not found"));
  });

  it("pulls a row and shows git output", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce("Already up to date."); // pull_package
    invokeMock.mockResolvedValueOnce(PACKAGES); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (rows()[0].querySelector(".pkg-pull") as HTMLButtonElement).click();

    await vi.waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("pull_package", {
        namespace: "local",
        name: "hello",
        version: "0.1.0",
      }),
    );
    await vi.waitFor(() => expect(status()).toBe("Already up to date."));
    expect(onPackagesChangedMock).toHaveBeenCalled();
  });

  it("summarizes pull-all results including failures", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce([
      { namespace: "local", name: "hello", version: "0.1.0", ok: true, message: "Already up to date." },
      { namespace: "local", name: "bye", version: "0.1.0", ok: false, message: "merge conflict" },
    ]); // pull_all_packages
    invokeMock.mockResolvedValueOnce(PACKAGES); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    document.getElementById("pkgPullAll")!.click();

    await vi.waitFor(() => expect(status()).toContain("1 pulled, 1 failed"));
    expect(status()).toContain("merge conflict");
  });

  it("requires a second click to remove", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce(undefined); // remove_package
    invokeMock.mockResolvedValueOnce([]); // reload
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    const remove = rows()[0].querySelector(".pkg-remove") as HTMLButtonElement;
    remove.click();
    expect(invokeMock).toHaveBeenCalledTimes(1); // armed, nothing invoked
    expect(remove.textContent).toBe("Confirm?");

    remove.click();
    await vi.waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("remove_package", {
        namespace: "local",
        name: "hello",
        version: "0.1.0",
      }),
    );
    await vi.waitFor(() => expect(status()).toContain("Removed @local/hello:0.1.0"));
    expect(onPackagesChangedMock).toHaveBeenCalled();
  });

  it("drops a stale status message when the dialog is reopened", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce("Already up to date."); // pull_package
    invokeMock.mockResolvedValueOnce(PACKAGES); // reload after pull
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    (rows()[0].querySelector(".pkg-pull") as HTMLButtonElement).click();
    await vi.waitFor(() => expect(status()).toBe("Already up to date."));

    invokeMock.mockResolvedValueOnce(PACKAGES); // list on reopen
    reopen();
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalledTimes(4));
    expect(status()).toBe("");
  });

  it("reports an empty package list when reopened", async () => {
    invokeMock.mockResolvedValueOnce(PACKAGES); // initial list
    invokeMock.mockResolvedValueOnce(undefined); // remove_package
    invokeMock.mockResolvedValueOnce([]); // reload after remove
    open();
    await vi.waitFor(() => expect(rows()).toHaveLength(2));

    const remove = rows()[0].querySelector(".pkg-remove") as HTMLButtonElement;
    remove.click(); // arm
    remove.click(); // confirm
    await vi.waitFor(() => expect(status()).toContain("Removed @local/hello:0.1.0"));

    invokeMock.mockResolvedValueOnce([]); // list on reopen
    reopen();
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalledTimes(4));
    expect(status()).toBe("No packages installed");
  });
});
