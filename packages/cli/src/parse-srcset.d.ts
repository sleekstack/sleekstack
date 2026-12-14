declare module 'parse-srcset' {
  export default function parse(value: string): Array<{ url: string; w?: number; h?: number; d?: number }>
}
