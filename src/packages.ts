import {
  addPackage,
  listPackages,
  pullAllPackages,
  pullPackage,
  removePackage,
  type PackageInfo,
} from "./fileio";
import { TYPST_UNAVAILABLE_MARKER } from "./preview";

const NAMESPACE_RE = /^[a-z0-9_-]+$/;

export interface PackageDialogHooks {
  /** Called after any change that could affect compilation (add, pull, remove). */
  onPackagesChanged(): void;
}

interface Elements {
  dlg: HTMLDialogElement;
  status: HTMLDivElement;
  table: HTMLDivElement;
  form: HTMLFormElement;
  url: HTMLInputElement;
  namespace: HTMLInputElement;
}

function elements(): Elements {
  const byId = <T extends HTMLElement>(id: string): T =>
    document.getElementById(id) as T;
  return {
    dlg: byId("packageDialog"),
    status: byId("pkgStatus"),
    table: byId("pkgTable"),
    form: byId("pkgAddForm"),
    url: byId("pkgUrl"),
    namespace: byId("pkgNamespace"),
  };
}

function setStatus(status: HTMLDivElement, message: string, isError = false): void {
  status.textContent = message;
  status.classList.toggle("err", isError);
}

async function reload(elems: Elements, hooks: PackageDialogHooks): Promise<void> {
  try {
    const packages = await listPackages();
    renderRows(elems, packages, hooks);
    // ponytail: keep the action's message ("Added ...", "Removed ...") visible;
    // only report emptiness when nothing else is on screen.
    if (packages.length === 0 && elems.status.textContent === "") {
      setStatus(elems.status, "No packages installed");
    }
  } catch (err) {
    const message = String(err);
    setStatus(
      elems.status,
      message.includes(TYPST_UNAVAILABLE_MARKER)
        ? "Typst preview unavailable in this build"
        : message,
      true,
    );
  }
}

function renderRows(
  elems: Elements,
  packages: PackageInfo[],
  hooks: PackageDialogHooks,
): void {
  elems.table.replaceChildren();
  for (const pkg of packages) {
    const row = document.createElement("div");
    row.className = "pkg-row";

    const id = document.createElement("span");
    id.className = "pkg-id";
    id.textContent = `@${pkg.namespace}/${pkg.name}:${pkg.version}`;
    row.append(id);

    const origin = document.createElement("span");
    origin.className = "pkg-origin";
    origin.textContent = pkg.origin ?? "-";
    origin.title = pkg.description ?? "";
    row.append(origin);

    const pull = document.createElement("button");
    pull.type = "button";
    pull.className = "pkg-pull btn small";
    pull.textContent = "Pull";
    pull.disabled = pkg.origin === null;
    pull.onclick = () => void pullOne(elems, pkg, hooks);
    row.append(pull);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "pkg-remove btn small danger";
    remove.textContent = "Remove";
    remove.onclick = () => void removeOne(elems, pkg, remove, hooks);
    row.append(remove);

    elems.table.append(row);
  }
}

async function pullOne(
  elems: Elements,
  pkg: PackageInfo,
  hooks: PackageDialogHooks,
): Promise<void> {
  try {
    const out = await pullPackage(pkg.namespace, pkg.name, pkg.version);
    setStatus(
      elems.status,
      out || `@${pkg.namespace}/${pkg.name}:${pkg.version} pulled`,
    );
    hooks.onPackagesChanged();
    await reload(elems, hooks);
  } catch (err) {
    setStatus(elems.status, String(err), true);
  }
}

async function removeOne(
  elems: Elements,
  pkg: PackageInfo,
  button: HTMLButtonElement,
  hooks: PackageDialogHooks,
): Promise<void> {
  if (button.dataset.armed !== "true") {
    button.dataset.armed = "true";
    button.textContent = "Confirm?";
    window.setTimeout(() => {
      button.dataset.armed = "false";
      button.textContent = "Remove";
    }, 3000);
    return;
  }
  try {
    await removePackage(pkg.namespace, pkg.name, pkg.version);
    setStatus(elems.status, `Removed @${pkg.namespace}/${pkg.name}:${pkg.version}`);
    hooks.onPackagesChanged();
    await reload(elems, hooks);
  } catch (err) {
    setStatus(elems.status, String(err), true);
  }
}

async function addFromForm(elems: Elements, hooks: PackageDialogHooks): Promise<void> {
  const url = elems.url.value.trim();
  const namespace = elems.namespace.value.trim() || "local";
  if (url === "") {
    setStatus(elems.status, "Enter a git URL", true);
    return;
  }
  if (!NAMESPACE_RE.test(namespace)) {
    setStatus(
      elems.status,
      "Invalid namespace (lowercase letters, digits, -, _)",
      true,
    );
    return;
  }
  try {
    const info = await addPackage(url, namespace);
    setStatus(elems.status, `Added @${info.namespace}/${info.name}:${info.version}`);
    elems.url.value = "";
    hooks.onPackagesChanged();
    await reload(elems, hooks);
  } catch (err) {
    setStatus(elems.status, String(err), true);
  }
}

async function pullAll(elems: Elements, hooks: PackageDialogHooks): Promise<void> {
  try {
    const results = await pullAllPackages();
    const failed = results.filter((r) => !r.ok);
    const summary =
      failed.length === 0
        ? results.length === 0
          ? "No git packages to pull"
          : `Pulled ${results.length} package(s)`
        : `${results.length - failed.length} pulled, ${failed.length} failed: ` +
          failed
            .map((f) => `@${f.namespace}/${f.name}:${f.version} (${f.message})`)
            .join("; ");
    setStatus(elems.status, summary, failed.length > 0);
    if (results.length > 0) {
      hooks.onPackagesChanged();
      await reload(elems, hooks);
    }
  } catch (err) {
    setStatus(elems.status, String(err), true);
  }
}

export function openPackagesDialog(hooks: PackageDialogHooks): void {
  const elems = elements();
  // ponytail: the dialog DOM is static, so a message from a previous session
  // would outlive a close/reopen. Reset before the first load.
  setStatus(elems.status, "");
  void reload(elems, hooks);
  elems.form.onsubmit = (event) => {
    event.preventDefault();
    void addFromForm(elems, hooks);
  };
  document.getElementById("pkgPullAll")!.onclick = () => void pullAll(elems, hooks);
  document.getElementById("pkgClose")!.onclick = () => elems.dlg.close();
  elems.dlg.showModal();
}
