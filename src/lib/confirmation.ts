export function matchesConfirmationPhrase(value: string, phrase: string): boolean {
  return value.trim().toUpperCase() === phrase.toUpperCase();
}
