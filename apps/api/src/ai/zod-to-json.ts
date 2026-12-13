import { z } from 'zod'

/** Minimal zod-schema → JSON Schema conversion for prompt embedding. Avoids a
 * heavy dependency; covers the shapes used by the draft schemas. */
export function zodToJsonSchema(schema: z.ZodType): unknown {
  if (schema instanceof (z as never as { ZodObject: never }).ZodObject) {
    const properties: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(
      (schema as unknown as { shape: Record<string, z.ZodType> }).shape,
    )) {
      properties[key] = zodToJsonSchema(value)
    }
    return { type: 'object', properties, required: Object.keys(properties) }
  }
  const zod = z as unknown as Record<string, (v: z.ZodType) => boolean>
  const asEnum = schema as unknown as { options: unknown[] }
  for (const [name, check] of Object.entries({
    ZodString: zod.ZodString,
    ZodNumber: zod.ZodNumber,
    ZodBoolean: zod.ZodBoolean,
    ZodNullable: zod.ZodNullable,
    ZodOptional: zod.ZodOptional,
    ZodArray: zod.ZodArray,
    ZodEnum: zod.ZodEnum,
    ZodUnion: zod.ZodUnion,
    ZodLiteral: zod.ZodLiteral,
  })) {
    if (check && schema instanceof (check as never)) {
      if (name === 'ZodArray')
        return {
          type: 'array',
          items: zodToJsonSchema((schema as unknown as { element: z.ZodType }).element),
        }
      if (name === 'ZodNullable' || name === 'ZodOptional')
        return zodToJsonSchema((schema as unknown as { unwrap: () => z.ZodType }).unwrap())
      if (name === 'ZodEnum') return { type: 'string', enum: asEnum.options }
      if (name === 'ZodUnion')
        return {
          anyOf: (schema as unknown as { options: z.ZodType[] }).options.map((o) =>
            zodToJsonSchema(o),
          ),
        }
      if (name === 'ZodLiteral')
        return { type: 'string', enum: [(schema as unknown as { value: unknown }).value] }
      return { type: name.replace('Zod', '').toLowerCase() }
    }
  }
  return { type: 'string' }
}
