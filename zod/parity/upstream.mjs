import { readFileSync } from 'node:fs';
import * as z from 'zod';
const schemas = {
  string: z.string(),
  number: z.number(),
  bool: z.boolean(),
  stringLimits: z.string().min(2).max(5),
  codepoints: z.string().length(2),
  multipleChecks: z.string().min(3).max(4).regex(/^[A-Z]+$/),
  email: z.email(),
  regex: z.string().regex(/^[a-z]+$/),
  normalized: z.string().trim().toLowerCase(),
  uppercase: z.string().toUpperCase(),
  integer: z.number().int(),
  positive: z.number().positive(),
  bounded: z.number().min(0).max(10),
  enum: z.enum(["red","blue"]),
  literal: z.literal(3),
  null: z.null(),
  stringArray: z.array(z.string()).min(1),
  object: z.object({ name:z.string(), age:z.number().int().optional() }),
  strict: z.strictObject({name:z.string()}),
  loose: z.looseObject({name:z.string()}),
  optional: z.object({ value:z.string().optional() }),
  nullable: z.object({ value:z.string().nullable() }),
  nullish: z.object({ value:z.string().nullish() }),
  defaults: z.object({ role:z.string().default("user"), items:z.array(z.string()).default(["starter"]) }),
  optionalDefault: z.object({role:z.string().default("user").optional()}),
  nested: z.object({ users:z.array(z.object({email:z.email()})) }),
  union: z.union([z.string(),z.number()]),
  partial: z.object({name:z.string(), age:z.number()}).partial(),
  extended: z.object({name:z.string()}).extend({active:z.boolean()}),
  any: z.any(),
  refine: z.number().refine(x=>x%2===0,"Expected even number"),
};
const cases=JSON.parse(readFileSync(new URL("./cases.json",import.meta.url)));
const results=cases.map(c=>{
  const r=schemas[c.schema].safeParse(c.input);
  return r.success ? {id:c.id,success:true,data:r.data} : {id:c.id,success:false,issues:r.error.issues.map(i=>({
    code:i.code,path:i.path,...(i.keys?{keys:[...i.keys].sort()}:{}),
  }))};
});
console.log(JSON.stringify(results));
