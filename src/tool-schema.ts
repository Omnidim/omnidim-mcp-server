import { z } from 'zod';
import { jsonSchemaToZod, type JsonSchema } from 'json-schema-to-zod';

export function buildToolSchema(jsonSchema: unknown): z.ZodType {
    if (typeof jsonSchema !== 'object' || jsonSchema === null) return z.looseObject({});
    try {
        const schema = new Function('z', `return (${jsonSchemaToZod(jsonSchema as JsonSchema)});`)(z);
        if (typeof schema?.parse === 'function') return schema;
    } catch (e) {
        if (!(e instanceof SyntaxError || e instanceof ReferenceError || e instanceof TypeError)) throw e;
    }
    return z.fromJSONSchema(jsonSchema as z.core.JSONSchema.JSONSchema);
}
