import type { ManualOrderInput, PlaceOrderRequest } from "@klikgo/types";
import { normalizePhilippineMobile } from "../auth/phone";
import type { SessionUser } from "../auth/session-user";
import type { ConsoleAccess } from "../ops/console-access";
import type { OrderService, PaymentReturnUrls, PlacedOrder } from "../ordering/order-service";
import { ConflictError, NotFoundError, ValidationError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";

/** A saved address of the customer, as the manual-order form offers it. */
export interface ManualOrderAddress {
  readonly id: string;
  readonly label: string;
  readonly street: string | null;
  readonly landmark: string | null;
  readonly barangay: string | null;
  readonly city: string | null;
  readonly notes: string | null;
  readonly contactPhone: string | null;
  readonly lat: number;
  readonly lng: number;
}

/** The customer a phone order is for: their account (with roles) and saved addresses. */
export interface ManualOrderCustomer {
  readonly user: SessionUser;
  readonly name: string | null;
  readonly addresses: readonly ManualOrderAddress[];
}

export interface IManualOrderLookup {
  /** The active customer with this E.164 number, or null. */
  byPhone(phone: string): Promise<ManualOrderCustomer | null>;
  /** The store's zone, or null when there is no such store. */
  storeZone(merchantId: string): Promise<string | null>;
}

/** What the form shows after looking the customer up (never the account's roles or ids). */
export interface ManualOrderCustomerView {
  readonly name: string | null;
  readonly addresses: readonly Omit<ManualOrderAddress, "lat" | "lng">[];
}

const NO_CUSTOMER =
  "No KlikGo customer has this number. Ask them to sign in to the app once, then try again.";

/**
 * Phone orders (docs/BUSINESS.md §9.2.4 "order management"): a coordinator or admin places an
 * order for a customer who called in. It runs the customer's own checkout, so the store, menu
 * prices, fees, zone and invite-only rules all apply. It is cash on delivery to the customer's
 * saved address, and the audit log records who placed it and why.
 */
export class ManualOrderService {
  constructor(
    private readonly deps: {
      readonly access: ConsoleAccess;
      readonly lookup: IManualOrderLookup;
      readonly orders: Pick<OrderService, "placeOrder">;
      readonly newKey: () => string;
    },
  ) {}

  async customer(
    user: SessionUser | null,
    phone: string,
  ): Promise<Result<ManualOrderCustomerView, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const found = await this.find(phone);
    if (!found.ok) return found;
    return ok({
      name: found.value.name,
      addresses: found.value.addresses.map(({ lat: _lat, lng: _lng, ...address }) => address),
    });
  }

  async place(
    user: SessionUser | null,
    input: ManualOrderInput,
    urls: PaymentReturnUrls,
  ): Promise<Result<PlacedOrder, AppError>> {
    const allowed = this.deps.access.scope(user);
    if (!allowed.ok) return allowed;
    const zoneId = await this.deps.lookup.storeZone(input.merchantId);
    if (!zoneId) return err(new NotFoundError("Store", input.merchantId));
    const inZone = this.deps.access.inZone(allowed.value.user, zoneId, "Store", input.merchantId);
    if (!inZone.ok) return inZone;
    const found = await this.find(input.customerPhone);
    if (!found.ok) return found;
    const customer = found.value;
    const address = customer.addresses.find((saved) => saved.id === input.addressId);
    if (!address) return err(new NotFoundError("Address", input.addressId));
    if (!address.landmark || !address.contactPhone) {
      return err(
        new ConflictError("This address needs a landmark and contact number. Ask the customer."),
      );
    }
    const request: PlaceOrderRequest = {
      merchantId: input.merchantId,
      items: input.items,
      dropoff: { lat: address.lat, lng: address.lng },
      tipCentavos: 0,
      paymentMethod: "cod",
      address: {
        label: address.label,
        landmark: address.landmark,
        contactPhone: address.contactPhone,
        ...(address.street ? { street: address.street } : {}),
        ...(address.barangay ? { barangay: address.barangay } : {}),
        ...(address.city ? { city: address.city } : {}),
        ...(address.notes ? { notes: address.notes } : {}),
      },
    };
    const placed = await this.deps.orders.placeOrder(request, {
      idempotencyKey: this.deps.newKey(),
      actor: customer.user,
      urls,
    });
    if (!placed.ok) return placed;
    await this.deps.access.record(
      inZone.value,
      "order.manual_create",
      { type: "orders", id: placed.value.orderId },
      { reason: input.reason, customerId: customer.user.id, merchantId: input.merchantId },
    );
    return placed;
  }

  private async find(phone: string): Promise<Result<ManualOrderCustomer, AppError>> {
    const normalised = normalizePhilippineMobile(phone);
    if (!normalised.ok) {
      return err(
        new ValidationError(normalised.error.message, [
          { path: "customerPhone", message: normalised.error.message },
        ]),
      );
    }
    const customer = await this.deps.lookup.byPhone(normalised.value);
    if (!customer) {
      return err(
        new ValidationError(NO_CUSTOMER, [{ path: "customerPhone", message: NO_CUSTOMER }]),
      );
    }
    return ok(customer);
  }
}
