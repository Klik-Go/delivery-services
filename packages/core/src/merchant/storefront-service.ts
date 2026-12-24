import type { OpeningStatus } from "../catalog/hours";
import { orderWindow } from "../ordering/schedule";
import type { IPilotSettings } from "../pilot/ports";
import type { Clock } from "../ports/clock";
import { NotFoundError, type AppError } from "../shared/errors";
import { err, ok, type Result } from "../shared/result";
import type { MenuCategoryView, MenuService } from "./menu-service";
import type { IMenuRepository, IStorefrontRepository, Storefront } from "./ports";

/** The public page of a live store at /stores/:slug: its details and menu, read-only. */
export class StorefrontService {
  constructor(
    private readonly deps: {
      storefronts: IStorefrontRepository;
      menus: IMenuRepository;
      menuService: MenuService;
      clock: Clock;
      /** scheduled_orders switch; scheduling counts as on when not wired. */
      pilot?: IPilotSettings;
    },
  ) {}

  /**
   * A live store, its menu (empty categories hidden) and whether it takes orders now (with the
   * first time it can be scheduled for later today), or NOT_FOUND.
   */
  async store(slug: string): Promise<
    Result<
      {
        store: Storefront;
        menu: MenuCategoryView[];
        opening: OpeningStatus;
        firstSlot: string | null;
      },
      AppError
    >
  > {
    const store = await this.deps.storefronts.bySlug(slug);
    if (!store) return err(new NotFoundError("Store", slug));
    const [categories, scheduled] = await Promise.all([
      this.deps.menus.menu(store.merchantId),
      this.deps.pilot ? this.deps.pilot.current().then((p) => p.scheduledOrders) : true,
    ]);
    const menu = this.deps.menuService
      .withPhotos(categories)
      .filter((category) => category.items.length > 0);
    return ok({ store, menu, ...orderWindow(store, this.deps.clock.now(), scheduled) });
  }
}
