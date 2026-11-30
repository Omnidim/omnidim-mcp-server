export function isFsError(e: unknown): e is NodeJS.ErrnoException {
    return e instanceof Error && typeof (e as NodeJS.ErrnoException).code === "string";
}

export function isNetworkError(e: unknown): boolean {
    return e instanceof TypeError || (e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError"));
}

export function unlessFsError<T>(run: () => T, fallback: T): T {
    try {
        return run();
    } catch (e) {
        if (isFsError(e)) return fallback;
        throw e;
    }
}
