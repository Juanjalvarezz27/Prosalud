export function hasProductHistory(actions: readonly string[]): boolean {
  return actions.some((action) => action !== "PRODUCT_CREATED");
}
