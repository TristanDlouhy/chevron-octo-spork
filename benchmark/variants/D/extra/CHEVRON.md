# Chevron rules

This project is written in Chevron, a strict TypeScript dialect. The code is plain TypeScript, but its
architecture is fixed: every module has the same layout, the same layers and the same error handling.
Follow every rule below. When a rule and your habit disagree, the rule wins.

## Modules and layers

Code is split into modules by business capability. A module lives in `src/modules/<module>/` and has
exactly this layout (empty layer folders may be left out, no other folders or files are allowed, no
subfolders inside a layer):

```
src/modules/<module>/
├── index.ts                              public API of the module, re-exports only
├── <module>.module.ts                    composition root of the module
├── domain/<name>.ts                      data types, error types, pure functions
├── ports/<name>.port.ts                  one port interface per file
├── services/<name>.service.ts            service interface
├── services/<name>.service.impl.ts       its one implementation
├── use-cases/<verb>-<noun>.use-case.ts       use case interface
├── use-cases/<verb>-<noun>.use-case.impl.ts  its one implementation
└── adapters/<technology>-<name>.adapter.ts   implements a port, or calls use cases
```

| Layer       | Contains                                                                   | I/O       |
| ----------- | -------------------------------------------------------------------------- | --------- |
| `domain`    | `type` aliases, tagged error types, pure functions                         | no        |
| `ports`     | interfaces for everything the module needs from outside (storage, clock)   | no        |
| `services`  | reusable logic over ports that at least two use cases need                 | via ports |
| `use-cases` | exactly one business operation each; orchestrates services and ports       | via ports |
| `adapters`  | port implementations (storage, devices) and driving adapters (HTTP routes) | yes       |

Call direction: driving adapter → use case → service → port ← driven adapter (implements the port).
Use cases are the only orchestrators. Services never call services or use cases. Use cases never call
use cases of their own module. Adapters call only use cases.

Application level: `src/main.ts` is the application composition root. It creates each module through
its `create<Module>Module` function, wires modules together and starts the HTTP server. HTTP routes are
driving adapters in the `adapters/` folder of the module they belong to (`http-<name>.adapter.ts`).

Tests sit next to the tested file as `<file>.test.ts`.

## TypeScript configuration

`tsconfig.json` keeps everything it has and additionally sets these `compilerOptions` to `true`:
`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`,
`noImplicitReturns`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`,
`useUnknownInCatchVariables`, `verbatimModuleSyntax`.

## Naming

- File names are kebab-case with the suffix of their layer, as in the layout above.
- The main declaration follows from the file name: `order-repository.port.ts` exports
  `interface OrderRepository`; `price-calculator.service.ts` exports `interface PriceCalculatorService`
  and `price-calculator.service.impl.ts` exports `class PriceCalculatorServiceImpl`;
  `place-order.use-case.ts` exports `interface PlaceOrder` and `place-order.use-case.impl.ts` exports
  `class PlaceOrderImpl`; `in-memory-order-repository.adapter.ts` exports `class InMemoryOrderRepository`;
  `ordering.module.ts` exports `function createOrderingModule`.
- Contract files may also export types that start with the same name (`PlaceOrderInput`,
  `PlaceOrderError`). Implementation and adapter files export only their class.
- Named exports only, no `export default`.
- `index.ts` exists only in the module root and holds only named re-exports (`export { … } from`,
  `export type { … } from`, no `export *`): domain types, contract interfaces with
  their input/output/error types, adapter classes and `create<Module>Module`. Never `*.impl.ts`.

## Exactly one level of abstraction

- Every service and use case is a pair: one interface file and one `.impl.ts` with exactly one class
  that `implements` exactly that interface.
- Ports have no `.impl.ts`; adapters implement them.
- No `extends` on classes, no `abstract` classes, no interface inheritance. Reuse through injection or
  pure functions in `domain/`.
- `interface` is only for contracts (ports, services, use cases). Data, errors, inputs and outputs are
  `type` aliases. `domain/` contains no classes.
- A use case interface has exactly one method `execute(input: <UseCase>Input)` returning
  `Result<…, <UseCase>Error>` or `ResultAsync<…, <UseCase>Error>`.
- Implementations (`*.impl.ts`) receive dependencies only as `private readonly` constructor
  parameters, typed as a contract or a domain `type`. Inside `*.impl.ts` there is no `new` of your own
  classes (library classes such as `Map` are fine) and no module-level `let` or `var`. Adapters also
  take their dependencies through the constructor, but may use technical types there (clients,
  servers, seed data).
- Only `<module>.module.ts` (and tests) import `*.impl.ts`. Everything else depends on interfaces.

## Imports

| File imports →       | domain | ports  | service interface | use case interface | adapters | other module `index.ts`  |
| -------------------- | :----: | :----: | :---------------: | :----------------: | :------: | :----------------------: |
| `domain`             |  yes   |   no   |        no         |         no         |    no    |            no            |
| `ports`              |  yes   |   no   |        no         |         no         |    no    |            no            |
| service interface    |  yes   | types¹ |        no         |         no         |    no    |            no            |
| service impl         |  yes   |  yes   |     own only      |         no         |    no    |            no            |
| use case interface   |  yes   | types¹ |      types¹       |         no         |    no    |            no            |
| use case impl        |  yes   |  yes   |        yes        |      own only      |    no    | use case interfaces only |
| `adapters`           |  yes   |  yes   |        no         |        yes         |    no    |            no            |
| `<module>.module.ts` |  yes   |  yes   |        yes        |        yes         |   yes    |           yes            |

¹ only `import type` of error types that appear in its own error type. No file imports any `*.impl.ts`
except the composition root. Other modules are imported only through their `index.ts`, never deep.
The import graph has no cycles, neither between files nor between modules.

npm packages and Node built-ins (`node:http`, `node:fs`, …) are imported only in `adapters/`, in
`<module>.module.ts` and in `src/main.ts`. The one exception is `neverthrow`, allowed everywhere. Global
I/O and time sources (`fetch`, `process`, `console`, `setTimeout`, `Date.now()`, `new Date()`,
`Math.random()`) are also adapter-only; the core gets them through ports (for example a `Clock` port).

## Errors are values

- Use `neverthrow` (`npm install neverthrow`): `Result`, `ResultAsync`, `ok`, `err`.
- Every method of a contract, and every exported domain function that can fail, returns `Result` or
  `ResultAsync`. Never `void`, `undefined` or a bare `Promise<T>` from a contract method.
- Error types are tagged objects: `type OrderNotFound = { readonly type: 'OrderNotFound'; readonly id: OrderId }`.
  The `type` value equals the type name. Unions of them are the error type of a result. No `Error`
  classes, strings or enums as errors.
- No `throw`, `Promise.reject` or throwing `async` functions in `domain`, `ports`, `services` or
  `use-cases`.
- `try`/`catch` and `.catch()` only in `adapters/`; an adapter turns an exception of foreign code into a
  tagged error of its port (`ResultAsync.fromPromise(promise, (cause) => ({ type: '…', cause }))`).

## Types

- No `any`, explicit or implicit. Unknown values are `unknown` and narrowed with type guards.
- No type assertions (`x as T`, `<T>x`) and no non-null assertions (`x!`). `as const` is allowed.
- No `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` and no `eslint-disable` comments. Fix the cause.
- Exported functions and all class methods declare parameter and return types.

## Example

A use case in a module `ordering`:

```ts
// src/modules/ordering/domain/order.ts
export type OrderId = string;
export type Order = { readonly id: OrderId; readonly total: number };
export type OrderNotFound = { readonly type: 'OrderNotFound'; readonly id: OrderId };
export function orderNotFound(id: OrderId): OrderNotFound {
  return { type: 'OrderNotFound', id };
}

// src/modules/ordering/ports/order-repository.port.ts
import type { ResultAsync } from 'neverthrow';
import type { Order, OrderId } from '../domain/order.js';
export type OrderRepositoryError = {
  readonly type: 'OrderRepositoryError';
  readonly cause: unknown;
};
export interface OrderRepository {
  findById(id: OrderId): ResultAsync<Order | undefined, OrderRepositoryError>;
}

// src/modules/ordering/use-cases/find-order.use-case.ts
import type { ResultAsync } from 'neverthrow';
import type { Order, OrderNotFound } from '../domain/order.js';
import type { OrderRepositoryError } from '../ports/order-repository.port.js';
export type FindOrderInput = { readonly id: string };
export type FindOrderError = OrderNotFound | OrderRepositoryError;
export interface FindOrder {
  execute(input: FindOrderInput): ResultAsync<Order, FindOrderError>;
}

// src/modules/ordering/use-cases/find-order.use-case.impl.ts
import { errAsync, okAsync, type ResultAsync } from 'neverthrow';
import { orderNotFound, type Order } from '../domain/order.js';
import type { OrderRepository } from '../ports/order-repository.port.js';
import type { FindOrder, FindOrderError, FindOrderInput } from './find-order.use-case.js';
export class FindOrderImpl implements FindOrder {
  public constructor(private readonly orders: OrderRepository) {}
  public execute(input: FindOrderInput): ResultAsync<Order, FindOrderError> {
    return this.orders
      .findById(input.id)
      .andThen((order) =>
        order === undefined ? errAsync(orderNotFound(input.id)) : okAsync(order),
      );
  }
}

// src/modules/ordering/ordering.module.ts
import { InMemoryOrderRepository } from './adapters/in-memory-order-repository.adapter.js';
import { FindOrderImpl } from './use-cases/find-order.use-case.impl.js';
import type { FindOrder } from './use-cases/find-order.use-case.js';
export function createOrderingModule(): { readonly findOrder: FindOrder } {
  const orders = new InMemoryOrderRepository();
  return { findOrder: new FindOrderImpl(orders) };
}

// src/modules/ordering/index.ts
export type { Order, OrderNotFound } from './domain/order.js';
export type { FindOrder, FindOrderError, FindOrderInput } from './use-cases/find-order.use-case.js';
export { createOrderingModule } from './ordering.module.js';
```

Relative imports end in `.js` (the project compiles with `module: nodenext`).
