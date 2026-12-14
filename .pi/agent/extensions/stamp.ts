import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function stampExtension(pi: ExtensionAPI) {
  let enabled = false;

  pi.registerCommand("stamp", {
    description: "Toggle timestamps on user messages.",
    handler: async (_args, ctx) => {
      enabled = !enabled;
      ctx.ui.notify(`Timestamp mode ${enabled ? "on" : "off"}`, "info");
    },
  });

  pi.on("input", (event) => {
    if (!enabled) return { action: "continue" };

    const now = new Date();
    const timestamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("/") + ` ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    return { action: "transform", text: `[${timestamp}] ${event.text}` };
  });
}
