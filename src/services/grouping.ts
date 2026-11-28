import type { Decimal } from 'decimal.js';

export interface CardGroup<T> {
  cards: T[];
}

const clusters = (links: readonly (readonly string[])[]): number[][] => {
  const parent = links.map((_, index) => index);

  const root = (index: number): number => {
    let current = index;

    while (parent[current] !== current) {
      parent[current] = parent[parent[current]];
      current = parent[current];
    }

    return current;
  };

  const owners = new Map<string, number>();

  links.forEach((keys, index) => {
    for (const key of keys) {
      const owner = owners.get(key);

      if (owner === undefined) {
        owners.set(key, index);
      } else {
        parent[root(index)] = root(owner);
      }
    }
  });

  const groups = new Map<number, number[]>();

  for (let index = 0; index < links.length; index += 1) {
    const groupRoot = root(index);
    const group = groups.get(groupRoot);

    if (group) {
      group.push(index);
    } else {
      groups.set(groupRoot, [index]);
    }
  }

  return [...groups.values()];
};

export const groupCards = <T>(
  views: T[],
  links: readonly (readonly string[])[],
  profits: Decimal[],
  mark: (card: T, best: boolean) => T
): CardGroup<T>[] => {
  const groups: [number, CardGroup<T>][] = [];

  for (const cluster of clusters(links)) {
    const members = [...cluster].sort((first, second) => profits[second].cmp(profits[first]));
    let cards = members.map((index) => views[index]);

    if (cards.length > 1) {
      cards = [mark(cards[0], true), ...cards.slice(1).map((card) => mark(card, false))];
    }

    groups.push([Math.min(...cluster), { cards }]);
  }

  return groups.sort((first, second) => first[0] - second[0]).map(([, group]) => group);
};
