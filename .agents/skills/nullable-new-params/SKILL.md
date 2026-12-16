---
name: nullable-new-params
description: 'Internal APIs dont need to be backwards compatible'
---

When adding new parameters, often they are made optional:

```tsx
type MyType = {
   existedBefore: number;
   newAddition?: number;
}
```

I don't want that.
For INTERNAL structures, I don't ever expect old payloads.  
Remotion version must be aligned otherwise there is an error at runtime, so don't expect old clients or old servers, or any version mixes.

Either make it explicitly nullable or undefined if it can be absent:

```tsx
type MyType = {
   existedBefore: number;
   newAddition: number | null;
}
```

```tsx
type MyType = {
   existedBefore: number;
   newAddition: number | undefined;
}
```

or make it mandatory:

```tsx
type MyType = {
   existedBefore: number;
   newAddition: number;
}
```

This applies to INTERNAL structures. What is an INTERNAL structure?
Anything that is not PUBLIC API. What is a PUBLIC API?

- It is documented in packages/docs
- It is already released in a version
- It is not marked as experimental. Any doc pages saying experimental APIs should also be treated as non-backwards compatible.
