/** Subscribes to the engine-fatal signal; a render without the preload bridge (static fixtures) subscribes to nothing. */
export const watchEngineFatal = (bridge: { onEngineFatal?: (cb: () => void) => (() => void) | void } | undefined, cb: () => void): (() => void) | void => bridge?.onEngineFatal?.(cb);
