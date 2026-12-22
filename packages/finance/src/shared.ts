import { z } from "zod";

export const groupSchema = z.enum(["personal", "family"]);
export class StaleEntry extends Error {}
