import "server-only";
import {
  consolePermissionsOf,
  ForbiddenError,
  isFullAdmin,
  UnauthorizedError,
  type Action,
  type AppError,
  type SessionUser,
} from "@klikgo/core";
import { apiRuleFor, type ConsoleAccessView, type ConsoleRule } from "@/lib/console-rules";
import { getSessionUser } from "../auth/session";
import { getContainer } from "../container";

/** The authorization check behind a console rule. */
export function actionFor(rule: ConsoleRule): Action {
  if (rule === "console") return { type: "surface.open", surface: "admin" };
  if (rule === "full_admin") return { type: "console.full_admin" };
  return { type: "console.permission", permission: rule };
}

/** Whether this person meets a console rule (custom console roles included). */
export function meetsRule(user: SessionUser, rule: ConsoleRule): boolean {
  return getContainer().authz.can(user, actionFor(rule));
}

/** What the console's client needs to show or hide sections and buttons. */
export function consoleAccessOf(user: SessionUser): ConsoleAccessView {
  return { fullAdmin: isFullAdmin(user), permissions: [...consolePermissionsOf(user)] };
}

/**
 * The single check in front of every /api/admin handler: the route's console permission, so a
 * custom console role is enforced on every route. A route missing from API_RULES is refused (the
 * console-rules test keeps the list complete). Returns null when the request may go on.
 */
export async function consoleGate(request: Request): Promise<AppError | null> {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith("/api/admin/")) return null;
  const rule = apiRuleFor(request.method, pathname);
  if (!rule) return new ForbiddenError();
  const user = await getSessionUser();
  if (!user) return new UnauthorizedError();
  const decision = getContainer().authz.decide(user, actionFor(rule));
  if (decision.allowed) return null;
  if (decision.reason === "mfa_required")
    return new ForbiddenError("Verify with your authenticator app first.");
  return new ForbiddenError("Your role doesn't include this.");
}
