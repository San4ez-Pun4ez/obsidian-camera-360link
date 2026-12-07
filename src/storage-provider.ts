/**
 * Compatibility shim.
 *
 * The storage layer moved to `src/storage/storage-provider.ts` in 0.8.0, where the
 * interface and both implementations (vault and WebDAV) live together. Every
 * existing import keeps working through this re-export, so the capture pipeline
 * did not have to change when the second destination was added.
 */
export * from "./storage/storage-provider";
