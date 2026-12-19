import { formatPeso } from "../shared/money";
import type { NotificationParams, NotificationTemplate, RenderedNotification } from "./ports";

const text = (params: NotificationParams, key: string): string => String(params[key] ?? "");

type Renderer = (params: NotificationParams) => RenderedNotification;

/** "3 minutes" from the `minutes` the database sends (the admin's setting), else the old default. */
function minutes(params: NotificationParams, fallback: number): string {
  const value = Number(params.minutes ?? fallback);
  const n = Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
  return n === 1 ? "1 minute" : `${n} minutes`;
}

/** The words of every message. Short enough for one SMS (160 characters) where texted. */
const RENDERERS: Readonly<Record<NotificationTemplate, Renderer>> = {
  order_new: (p) => ({
    title: `New order ${text(p, "code")}`,
    body: `${formatPeso(Number(p.totalCentavos ?? 0))}. Please accept it within ${minutes(p, 3)}.`,
    url: "/merchant/orders",
  }),
  order_preparing: (p) => ({
    title: "Your order is being prepared",
    body: `${text(p, "store")} accepted ${text(p, "code")}. Ready in about ${text(p, "minutes")} minutes.`,
    url: `/orders/${text(p, "orderId")}`,
  }),
  order_ready: (p) => ({
    title: "Your order is ready",
    body: `${text(p, "store")} has ${text(p, "code")} ready for pickup.`,
    url: `/orders/${text(p, "orderId")}`,
  }),
  order_rejected: (p) => ({
    title: `${text(p, "store")} couldn't take your order`,
    body: `${text(p, "code")}: ${text(p, "reason")}. Any payment is refunded.`,
    url: `/orders/${text(p, "orderId")}`,
  }),
  order_cancelled: (p) => ({
    title: `Order ${text(p, "code")} was cancelled`,
    body: text(p, "reason"),
    url: `/orders/${text(p, "orderId")}`,
  }),
  order_store_timeout: (p) => ({
    title: `Order ${text(p, "code")} was cancelled`,
    body: `${text(p, "store")} didn't confirm in time. Any payment is refunded.`,
    url: `/orders/${text(p, "orderId")}`,
  }),
  merchant_order_waiting: (p) => ({
    title: "Klik Go",
    body: `Klik Go: order ${text(p, "code")} is waiting. Accept it on your dashboard within ${minutes(p, 2)} or it will be cancelled.`,
    url: "/merchant/orders",
  }),
  order_unacknowledged: (p) => ({
    title: `Order ${text(p, "code")} not confirmed`,
    body: `${text(p, "store")} hasn't confirmed after ${minutes(p, 2)}. Please call the store.`,
    url: `/admin`,
  }),
  store_strikes: (p) => ({
    title: `${text(p, "store")} missed ${text(p, "strikes")} orders`,
    body: `${text(p, "store")} let ${text(p, "strikes")} orders time out in ${text(p, "days")} days. No fee during the pilot; please check in with them.`,
    url: `/admin/merchants`,
  }),
  order_rider_assigned: (p) => ({
    title: "A rider took your order",
    body: `A rider accepted ${text(p, "code")} and will pick it up from ${text(p, "store")}.`,
    url: `/orders/${text(p, "orderId")}`,
  }),
  order_picked_up: (p) => ({
    title: "Your order is on the way",
    body: `${text(p, "code")} left ${text(p, "store")}. Follow your rider on the map.`,
    url: `/orders/${text(p, "orderId")}`,
  }),
  order_delivered: (p) => ({
    title: "Delivered. Enjoy!",
    body: `${text(p, "code")} from ${text(p, "store")} was delivered. Salamat sa Klik Go!`,
    url: `/orders/${text(p, "orderId")}`,
  }),
  rider_offer: (p) => ({
    title: `New job: earn ${formatPeso(Number(p.earningsCentavos ?? 0))}`,
    body: `Pickup at ${text(p, "store")}. Answer within ${text(p, "seconds")} seconds.`,
    url: "/rider",
  }),
  dispatch_unassigned: (p) => ({
    title: `No rider for ${text(p, "code")}`,
    body: `No rider took ${text(p, "code")} from ${text(p, "store")}. Please assign one.`,
    url: "/admin",
  }),
  rider_job_assigned: (p) => ({
    title: "You have a new job",
    body: `Klik Go gave you ${text(p, "code")} from ${text(p, "store")}. Open the app for details.`,
    url: "/rider",
  }),
  order_chat_store: (p) => ({
    title: `New message from ${text(p, "store")}`,
    body: `About your order ${text(p, "code")}. Open the chat to read and reply.`,
    url: `/orders/${text(p, "orderId")}/chat/store`,
  }),
  order_chat_rider: (p) => ({
    title: "New message from your rider",
    body: `About your order ${text(p, "code")}. Open the chat to read and reply.`,
    url: `/orders/${text(p, "orderId")}/chat/rider`,
  }),
  chat_store_message: (p) => ({
    title: `Customer message on ${text(p, "code")}`,
    body: "Open the order to read and reply.",
    url: "/merchant/orders",
  }),
  chat_rider_message: (p) => ({
    title: `Customer message on ${text(p, "code")}`,
    body: "Open your job to read and reply.",
    url: "/rider",
  }),
  report_ready: (p) => ({
    title: `Report ready: ${text(p, "name")}`,
    body: `Covers ${text(p, "period")}. Open Reports to download it.`,
    url: `/admin/reports?schedule=${text(p, "scheduleId")}`,
  }),
  rider_approved: () => ({
    title: "You're approved to ride",
    body: "Welcome to Klik Go! Open the rider app and go online to get jobs.",
    url: "/rider",
  }),
};

/** Puts a template into words. */
export function renderNotification(
  template: NotificationTemplate,
  params: NotificationParams,
): RenderedNotification {
  return RENDERERS[template](params);
}
