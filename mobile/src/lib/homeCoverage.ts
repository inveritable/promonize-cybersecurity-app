import { Platform } from "react-native";

export type HomeCoverageStatus = "active" | "limited" | "conditional";

export type HomeCoverageRow = { id: string; label: string; status: HomeCoverageStatus };

/** Short, honest surface summary shown under Live protection on Home. */
export function getHomeCoverageRows(): HomeCoverageRow[] {
  if (Platform.OS === "android") {
    return [
      { id: "apps", label: "Apps & screen", status: "active" },
      { id: "messages", label: "Messages", status: "active" },
      { id: "notifications", label: "Notifications", status: "active" },
      { id: "links", label: "Links", status: "limited" },
      { id: "calls", label: "Calls", status: "conditional" },
    ];
  }
  return [
    { id: "apps", label: "Apps & screen", status: "limited" },
    { id: "messages", label: "Messages", status: "active" },
    { id: "notifications", label: "Notifications", status: "limited" },
    { id: "links", label: "Links", status: "limited" },
    { id: "calls", label: "Calls", status: "conditional" },
  ];
}

export function homeCoverageStatusLabel(status: HomeCoverageStatus): { emoji: string; text: string } {
  switch (status) {
    case "active":
      return { emoji: "🟢", text: "Active" };
    case "limited":
      return { emoji: "🟡", text: "Limited" };
    case "conditional":
      return { emoji: "⚠️", text: "Conditional" };
  }
}
