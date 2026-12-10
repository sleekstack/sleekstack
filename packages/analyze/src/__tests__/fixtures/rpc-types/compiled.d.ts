import { Schema } from 'effect';
declare const Limited_base: Schema.TaggedErrorClass<Limited, "Limited", {
    readonly _tag: Schema.tag<"Limited">;
} & {
    retryAfter: typeof Schema.Number;
}>;
/** A Schema.TaggedError as tsc compiles it into a package's .d.ts. */
export declare class Limited extends Limited_base {
}
export {};
