export const STEP_TOLERANCE = 1e-9;

export const roundDownToStep = (qty: number, step: number): number => {
  if (step <= 0 || !Number.isFinite(qty)) {
    return qty;
  }

  return Math.floor(qty / step + STEP_TOLERANCE) * step;
};
