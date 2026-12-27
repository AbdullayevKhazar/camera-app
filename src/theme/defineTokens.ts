// Token trees contain plain objects, arrays and literals. Freeze once at module load.
export function defineTokens<const T extends object>(tokens: T): Readonly<T> {
  for (const value of Object.values(tokens)) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
      defineTokens(value);
    }
  }
  return Object.freeze(tokens);
}
