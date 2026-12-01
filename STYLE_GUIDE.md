# TypeScript Project Code Style Guide

## Contents

- [1. TypeScript](#1-typescript)
- [2. Modules and execution](#2-modules-and-execution)
- [3. Configuration and secrets](#3-configuration-and-secrets)
- [4. Errors and external services](#4-errors-and-external-services)
- [5. Long-running applications](#5-long-running-applications)
- [6. Tests](#6-tests)
- [7. Formatting and checks](#7-formatting-and-checks)

---

# 1. TypeScript

## 1.1. Correct operation

Running the code produces no errors or warnings in the console.

## 1.2. Code style, readability and consistency

### Naming variables, constants and functions

- External contracts are preserved: API fields in `snake_case` and prop names of third-party libraries are not renamed to satisfy the internal naming rules.
- Names of variables, parameters, properties and methods start with a lowercase letter and use `camelCase`.
- Names of simple constants are written in capital letters with words separated by underscores: `UPPER_SNAKE_CASE`. The exception is enum-like objects (a set of named variants of one type).
- The code contains no "magic values": each such value gets its own variable named like a constant.
- Names of values are English nouns. Abbreviated variable names are acceptable if the abbreviation is widely used.
- A function or method name contains a verb matching the action performed. The exception is handler and callback functions.
- Class handler methods are named `handle` + object name + event name. Examples: `handleOrderSubmit`, `handleSocketClose`.
- Callback functions are named with the `on` prefix: `onOrderPaid`, `onShutdown`.

### Enumerations

Enumerations (`enum` and enum-like objects) are named with singular English nouns and start with a capital letter. Enumeration values are declared as constants.

**Bad:**

```ts
const invoice = {
  draft: 'draft',
  paid: 'paid',
};

const InvoiceStatus = {
  paid: 'paid',
  pending: 'pending',
};
```

**Good:**

```ts
const InvoiceStatus = {
  DRAFT: 'draft',
  PAID: 'paid',
} as const;

const PaymentMethod = {
  CARD: 'card',
  TRANSFER: 'transfer',
} as const;
```

### Naming arrays

Arrays are named with plural nouns or with Hungarian notation (the type is included in the name).

**Bad:**

```ts
const amount = [10, 20, 30];

const invoice = {
  id: 'invoice-1',
  item: ['item-1', 'item-2'],
};
```

**Good:**

```ts
const amounts = [10, 20, 30];

const invoice = {
  id: 'invoice-1',
  itemsList: ['item-1', 'item-2'],
};
```

### Quotes

TypeScript and JavaScript code uses single quotes. JSON, YAML and other data files keep their standard quoting rules.

### Numbers

Monetary values, prices and quantities are not stored or compared as binary floating point when precision affects the result: use integer base units or a decimal library. Binary floating point is acceptable for metrics and ratios where the precision loss cannot affect the outcome.

### Types

- `any` is not used to silence a type error. If the shape is unknown, use `unknown` and narrow it.
- Type assertions (`as`) are avoided when a type guard or validation can express the same contract.
- Public function parameters and return values have explicit types. Local variables rely on inference when the type is obvious.
- Shared types live in `src/interfaces`; types used by a single module stay next to that module.
- External data is validated before it is used as an internal type. A cast does not replace validation.

### Control flow

- Blocks are always wrapped in braces, even for a single statement.
- `switch` statements handle every expected value and include a `default` branch.
- `async` functions contain `await`; a function that only returns a promise does not need to be `async`.
- Exceptions are not used for ordinary control flow.

## 1.3. Ordering of object properties, interface members and destructured fields

Properties are sorted alphabetically **within groups**. The order of the groups:

1. The `id` property.
2. All other properties.
3. Callbacks and methods: properties with the `on` prefix, methods, and any property whose value is a function.

**Good:**

```ts
const request = {
  id: 'order-1',
  amount: 100,
  currency: 'USD',
  onComplete: () => {},
};
```

The rule does not apply to dictionaries with computed keys (`[InvoiceStatus.PAID]: …`): the order of their keys determines the order of items in the collection.

## 1.4. File structure

- All TypeScript files of the application live in the `src` directory. Configuration files stay in the repository root.
- A project has one explicit entry point, usually `src/index.ts`. Frameworks may define their own conventional entry files; those names take precedence.
- Folders that do not apply to the project are not created.

Inside `src`, files are distributed across folders:

| Folder           | What belongs there                                                |
| ---------------- | ----------------------------------------------------------------- |
| `src/api`        | Clients for external HTTP APIs and request functions              |
| `src/adapters`   | Conversion of external data to the internal format and back       |
| `src/components` | UI components when the project has a user interface               |
| `src/config`     | Reading and validation of configuration and environment variables |
| `src/constants`  | Constants, enumerations and validation schemas                    |
| `src/hooks`      | Reusable UI hooks when the project uses a UI framework            |
| `src/interfaces` | Shared TypeScript types and interfaces                            |
| `src/layouts`    | Page shells when the project has a user interface                 |
| `src/scripts`    | Maintenance and automation commands run through Node.js           |
| `src/services`   | Application logic and integrations                                |
| `src/storage`    | Persistence, repositories and storage clients                     |
| `src/tests`      | Shared test helpers and fixtures                                  |
| `src/utils`      | Helper functions not tied to a specific feature                   |

- File names do not use mixed case: words are separated by hyphens, for example `order-book.ts` and `payment-form.tsx`.
- General files use the `.ts` extension; files that contain JSX use `.tsx`. JavaScript files are not added to the application.
- A component file name matches the name of the exported component in kebab-case, for example `payment-form.tsx` exports `PaymentForm`.
- A module's public functions and types are exported from the file that defines them.
- Tests, when they are added, are named `*.test.ts` or `*.test.tsx` and placed next to the files they test; shared test helpers live in `src/tests`.
- Build output and generated files are not committed and are not imported from the sources.

## 1.5. Structure of a TypeScript file

The elements of a file are arranged in this order:

1. Imports: runtime built-ins first, then external packages, then relative imports. Type-only imports use `import type`.
2. Constants and required types.
3. Functions and classes, ordered by the actual workflow: initialization and configuration, preparation and validation, entry, processing, exit, and cleanup.
4. Exports.

**Good:**

```ts
import { readFile } from 'node:fs/promises';

import { logger } from '../utils/logger.js';

const DEFAULT_LIMIT = 100;

export interface Order {
  id: string;
  amount: string;
  currency: string;
}

const isOrder = (value: unknown): value is Order => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const record = value as Record<string, unknown>;

  return (
    typeof record.id === 'string' &&
    typeof record.amount === 'string' &&
    typeof record.currency === 'string'
  );
};

export const loadOrders = async (path: string): Promise<Order[]> => {
  const text = await readFile(path, 'utf8');
  const data: unknown = JSON.parse(text);

  if (!Array.isArray(data) || !data.every(isOrder)) {
    throw new Error('invalid orders file');
  }

  return data;
};

export const reportOrders = (orders: Order[]): void => {
  logger.info(`loaded ${orders.length} orders`);

  if (orders.length > DEFAULT_LIMIT) {
    logger.warn(`expected at most ${DEFAULT_LIMIT} orders`);
  }
};
```

- Named exports are preferred. A default export is allowed when a module has one primary export.
- Imports from libraries and framework members use named imports where the library supports them.
- Use short directory imports only when a module has an `index.ts` public surface: `@/utils` instead of `@/utils/format-amount`. Direct file paths are kept for internal dependencies and to avoid circular imports.
- Circular imports between modules are avoided. Shared contracts are moved to a lower-level module.

## 1.6. Imports and exports

- Import order is: runtime built-ins, external packages, relative imports. A blank line separates the groups.
- Type-only imports use `import type` so that unused runtime imports are not left behind.
- Relative imports include the file extension when the runtime or compiler requires it. Node.js ESM projects use `.js`, for example `./config/env.js`; bundler-based projects follow their configured resolution.
- Importing a module for its side effects is explicit and rare.
- A module exports only what other modules use. A helper used inside one file is not exported.

---

# 2. Modules and execution

- New projects use ES modules: `import` and `export`, never `require` or `module.exports`.
- A project that runs on Node.js uses `"type": "module"` in `package.json` and a TypeScript module mode that matches the runtime. Browser projects use the module mode required by their bundler.
- `__dirname` and `__filename` are not used in ESM code. Use `import.meta` or a path helper.
- Scripts are named consistently: `dev` runs the sources with watch mode, `build` compiles or bundles the project, `start` runs the built entry point. The exact tools depend on the project.
- The build output is not committed and is not imported from the sources.
- A library exposes one public entry point, usually `src/index.ts`. Consumers do not import internal files.
- Code that runs in a browser does not import Node.js built-ins. Shared modules stay free of platform-specific APIs.

---

# 3. Configuration and secrets

- Configuration is read in `src/config` and validated at startup. The application fails fast with a clear message when a required value is missing or invalid.
- Configuration is passed to other modules as typed values; services do not read `process.env` or global configuration directly.
- Secrets are not committed, logged or included in error messages. When configuration values are introduced, an `.env.example` with variable names and placeholder values is committed instead of a real `.env`.
- Defaults are explicit and safe. A default that hides a missing production secret is not used.
- Build-time configuration for browser projects follows the bundler's convention and never exposes secrets to the client.

---

# 4. Errors and external services

- Every external request has a timeout.
- Retries are applied only to idempotent operations and are bounded. A retry has a clear stop condition.
- Responses from external APIs are validated before they reach the application logic.
- A failure of an external API is not replaced with mock data. The error is reported with enough context to diagnose it, without secrets.
- Errors are not silently swallowed. A caught error is either handled at the level that can recover or rethrown with added context and the original error attached as `cause`.
- Expected failures are logged once, at the level that decides what to do next.
- A public error message describes the failed operation without a stack trace, internal identifiers or credentials.

---

# 5. Long-running applications

This section applies to services, workers and other processes that keep running after startup.

- `SIGINT` and `SIGTERM` trigger a shutdown: stop accepting new work, close connections and timers, then exit.
- Shutdown is idempotent and does not leave promises, intervals or open handles running.
- Unhandled rejections and uncaught exceptions are logged and lead to a controlled shutdown.
- State that must survive a restart is persisted rather than kept only in memory.
- Startup validates external dependencies and reports a clear failure instead of appearing to work while every request fails.

---

# 6. Tests

This section applies when a project has tests.

- Test files are named `*.test.ts` or `*.test.tsx` and live next to the code they test. Shared helpers and fixtures live in `src/tests`.
- A test checks public behaviour rather than private implementation details.
- Tests are deterministic and do not depend on execution order.
- Network access in unit tests is mocked or replaced with local fixtures; integration tests that use real services are marked and run separately.
- A bug fix is covered by a regression test when the project has a test suite.

---

# 7. Formatting and checks

- Formatting is owned by Prettier (`.prettierrc`). Arguments about formatting are not resolved manually.
- ESLint checks correctness, imports and member ordering. Warnings are not left in the code: `yarn lint` runs with `--max-warnings 0`.
- `yarn format:check`, `yarn lint` and `yarn build` must pass before a change is committed.
- The pre-commit hook runs ESLint and Prettier through `lint-staged` on the changed files.
- Generated files and build output are excluded from linting and formatting.
- Comments follow the rules in [AGENTS.md](AGENTS.md).
