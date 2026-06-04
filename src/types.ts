// Public typed-event surface. Consumers augment `HotWireEvents` via TypeScript
// module augmentation to gain payload type-safety on every hook.
//
// Example (in consumer code):
//
//   declare module 'react-hot-wire' {
//     interface HotWireEvents {
//       'user:login': { id: string };
//       'cart:add': { sku: string; qty: number };
//     }
//   }
//
// Without augmentation, `EventName` collapses to `string` and
// `EventPayload<K>` collapses to `unknown`, preserving the untyped escape
// hatch.

export interface HotWireEvents {}

export type EventName = keyof HotWireEvents extends never
  ? string
  : keyof HotWireEvents;

export type EventPayload<K extends EventName> =
  HotWireEvents extends Record<K, infer P> ? P : unknown;
