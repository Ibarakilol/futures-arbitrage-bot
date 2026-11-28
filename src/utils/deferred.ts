export interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
}

export const createDeferred = (): Deferred => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });

  return { promise, resolve };
};
