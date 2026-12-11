/** The Chester panel owns its theme, independently of the device's appearance. */
export function panelScheme(host: HTMLElement): "light" | "dark" {
  return host.dataset.mutinyScheme === "dark" ? "dark" : "light";
}
