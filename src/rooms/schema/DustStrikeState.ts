import { schema, t, type SchemaType } from "@colyseus/schema";

export const DustStrikePlayer = schema({
  x: t.number(),
  y: t.number(),
  z: t.number(),
  vx: t.number(),
  vz: t.number(),
  r: t.number(),
  pitch: t.number(),
  weapon: t.string(),
  crouching: t.boolean(),
  hp: t.uint8(),
  armor: t.uint8(),
  alive: t.boolean(),
  kills: t.uint16(),
  deaths: t.uint16(),
  slot: t.uint8(),
});
export type DustStrikePlayer = SchemaType<typeof DustStrikePlayer>;

export const DustStrikeState = schema({
  players: t.map(DustStrikePlayer),
});
export type DustStrikeState = SchemaType<typeof DustStrikeState>;
