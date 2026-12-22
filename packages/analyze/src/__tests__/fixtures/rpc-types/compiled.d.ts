import { Schema } from 'effect';
declare const Limited_base: Schema.Class<Limited, Schema.TaggedStruct<"Limited", {
    readonly retryAfter: Schema.Number;
}>, import("effect/Cause").YieldableError>;
/** A Schema.TaggedError as tsc compiles it into a package's .d.ts. */
export declare class Limited extends Limited_base {
}
export {};
