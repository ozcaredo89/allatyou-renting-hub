// Planes que se pueden comprar en línea desde /assistance (#103). Precios en el backend.
export const CHECKOUT_PLAN_IDS = ["sos", "basico", "vip"] as const;
export type CheckoutPlanId = (typeof CHECKOUT_PLAN_IDS)[number];
