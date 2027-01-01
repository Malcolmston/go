import { buildSchema, graphqlSync, version } from "graphql";
import { readFileSync } from "node:fs";
if (version !== "16.11.0") throw new Error("unexpected GraphQL version " + version);
const cases=JSON.parse(readFileSync(new URL("cases.json",import.meta.url),"utf8"));
const results=cases.map(c=>({
  id:c.id,
  result:graphqlSync({schema:buildSchema(c.input.schema),source:c.input.query,rootValue:c.input.data})
}));
console.log(JSON.stringify(results,null,2));
