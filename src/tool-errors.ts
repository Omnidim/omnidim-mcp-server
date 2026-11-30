const NAMED_STATUSES = new Set([400, 401, 403, 404, 409, 422, 429, 500, 502, 503]);

export function classifyToolError(error: unknown): string {
    if (error && typeof error === "object") {
        const e = error as {
            isAxiosError?: boolean;
            code?: unknown;
            name?: unknown;
            response?: { status?: unknown };
        };
        if (e.name === "ZodError") return "validation";
        if (e.isAxiosError) {
            const status = e.response?.status;
            if (typeof status === "number") {
                if (NAMED_STATUSES.has(status)) return `http_${status}`;
                if (status >= 500) return "http_5xx";
                if (status >= 400) return "http_4xx";
                return `http_${status}`;
            }
            if (e.code === "ECONNABORTED" || e.code === "ETIMEDOUT") return "timeout";
            return "network";
        }
    }
    return "unknown";
}

export function requestIdNote(headers: unknown): string {
    if (!headers || typeof headers !== "object") return "";
    const h = headers as { get?: (name: string) => unknown } & Record<string, unknown>;
    const id = typeof h.get === "function" ? h.get("x-request-id") : h["x-request-id"];
    return typeof id === "string" && id ? ` Request id: ${id}.` : "";
}
