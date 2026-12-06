// The value the inspector's global setup provides (inspector/test/global-setup.ts).
export {};
declare module "vitest" {
  export interface ProvidedContext {
    rpcUrl: string;
  }
}
