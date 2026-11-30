export type JsonSchema = {
    type?: string | string[];
    description?: string;
    properties?: Record<string, JsonSchema>;
    required?: string[];
    allOf?: JsonSchema[];
    enum?: unknown[];
    [keyword: string]: unknown;
};

export interface ToolDef {
    name: string;
    description: string;
    inputSchema: JsonSchema;
    method: string;
    pathTemplate: string;
    executionParameters: { name: string; in: string }[];
    requestBodyContentType?: string;
    securityRequirements: unknown[];
}
