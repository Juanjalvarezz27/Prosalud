export function hasProductDocuments(references: {
  quoteItems: number;
  deliveryNoteItems: number;
}): boolean {
  return references.quoteItems > 0 || references.deliveryNoteItems > 0;
}
