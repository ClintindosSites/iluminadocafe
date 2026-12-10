export interface SavedOrder {
  id: number;
  accessToken: string;
  createdAt: string;
}

const MAX_SAVED_ORDERS = 50;

function getStorageKey(slug: string) {
  return `restaurant-orders:v1:${slug}`;
}

export function isValidOrderToken(token: unknown): token is string {
  return (
    typeof token === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      token,
    )
  );
}

export function getSavedOrders(slug: string): SavedOrder[] {
  if (typeof window === "undefined") return [];

  try {
    const stored = localStorage.getItem(getStorageKey(slug));

    if (!stored) return [];

    const orders = JSON.parse(stored);

    if (!Array.isArray(orders)) return [];

    return orders
      .filter(
        (order): order is SavedOrder =>
          order !== null &&
          typeof order === "object" &&
          Number.isSafeInteger(order.id) &&
          order.id > 0 &&
          isValidOrderToken(order.accessToken) &&
          typeof order.createdAt === "string" &&
          Number.isFinite(Date.parse(order.createdAt)),
      )
      .slice(0, MAX_SAVED_ORDERS);
  } catch {
    return [];
  }
}

export function saveOrder(
  slug: string,
  order: {
    id: number;
    accessToken: string;
  },
): boolean {
  if (typeof window === "undefined") return false;

  if (
    !Number.isSafeInteger(order.id) ||
    order.id <= 0 ||
    !isValidOrderToken(order.accessToken)
  ) {
    return false;
  }

  try {
    const orders = getSavedOrders(slug);

    const existing = orders.find(
      (item) => item.accessToken === order.accessToken,
    );

    const updated: SavedOrder[] = [
      {
        id: order.id,
        accessToken: order.accessToken,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      },
      ...orders.filter((item) => item.accessToken !== order.accessToken),
    ].slice(0, MAX_SAVED_ORDERS);

    localStorage.setItem(getStorageKey(slug), JSON.stringify(updated));

    return true;
  } catch {
    return false;
  }
}

export function removeSavedOrder(slug: string, accessToken: string): boolean {
  if (typeof window === "undefined") return false;

  try {
    const orders = getSavedOrders(slug).filter(
      (order) => order.accessToken !== accessToken,
    );

    localStorage.setItem(getStorageKey(slug), JSON.stringify(orders));

    return true;
  } catch {
    return false;
  }
}
