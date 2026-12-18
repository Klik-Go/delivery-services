"use client";

import { createContext, useContext, type JSX, type ReactNode } from "react";
import { allows, type ConsoleAccessView, type ConsoleRule } from "@/lib/console-rules";

const NONE: ConsoleAccessView = { fullAdmin: false, permissions: [] };
const ConsoleAccessContext = createContext<ConsoleAccessView>(NONE);

/** Shares the viewer's console permissions (from the server) with the console's screens. */
export function ConsoleAccessProvider({
  access,
  children,
}: {
  readonly access: ConsoleAccessView;
  readonly children: ReactNode;
}): JSX.Element {
  return <ConsoleAccessContext.Provider value={access}>{children}</ConsoleAccessContext.Provider>;
}

/**
 * Whether the viewer may do something, to hide buttons their role leaves out. The server checks
 * every request again (console gate), so this only keeps the screen honest.
 */
export function useConsoleCan(): (rule: ConsoleRule) => boolean {
  const access = useContext(ConsoleAccessContext);
  return (rule) => allows(access, rule);
}
