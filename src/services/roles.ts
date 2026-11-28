export interface ExchangeRoles {
  buy: ReadonlySet<string>;
  sell: ReadonlySet<string>;
}

export const allows = (roles: ExchangeRoles, buy: string, sell: string): boolean =>
  roles.buy.has(buy) && roles.sell.has(sell);
