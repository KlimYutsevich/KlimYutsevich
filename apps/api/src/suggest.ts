import {
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import type { Database } from "@finlad/database";
import { classifier, reviewer, type Classifier } from "@finlad/ai";
import {
  descriptionSchema,
  profileSchema,
  focusSchema,
  type ReviewMonth,
  suggestionSchema,
} from "@finlad/finance";
import { type Stars, planAccess } from "./stars";

export interface Assistant {
  classify: Classifier;
  review?: ReviewMonth;
  daily: number;
}
export function assistantFromEnv(): Assistant | undefined {
  if (process.env.FINLAD_AI_ENABLED !== "1") return;
  const { OPENAI_API_KEY: key, OPENAI_MODEL: model } = process.env;
  const daily = z.coerce
    .number()
    .int()
    .min(1)
    .max(500)
    .safeParse(process.env.FINLAD_AI_DAILY);
  if (!key || !model || !daily.success)
    throw new Error("Missing AI configuration");
  return {
    classify: classifier(key, model),
    daily: daily.data,
    review:
      process.env.FINLAD_AI_REVIEW_ENABLED === "1"
        ? reviewer(key, model)
        : undefined,
  };
}

export async function suggest(
  db: Database,
  personId: string,
  body: unknown,
  assistant?: Assistant,
  stars?: Stars,
) {
  if (!assistant) throw new NotFoundException();
  const base = z.object({ spaceId: z.uuid(), consent: z.literal(true) });
  const input = z
    .union([
      base.extend({ description: descriptionSchema }).strict(),
      base.extend({ profile: profileSchema }).strict(),
    ])
    .parse(body);
  const { spaceId } = input;
  if ("profile" in input && !assistant.review) throw new NotFoundException();
  await db.$transaction(async (tx) => {
    const membership = await tx.membership.findUnique({
      where: { personId_spaceId: { personId, spaceId } },
    });
    if (!membership) throw new NotFoundException();
    if (stars && !(await planAccess(tx, spaceId, personId, stars)).plus)
      throw new ForbiddenException();
    const calls = await tx.$executeRaw`
      INSERT INTO "AiUsage" ("personId","day","calls") VALUES (${personId}::uuid,(now() AT TIME ZONE 'UTC')::date,1)
      ON CONFLICT ("personId") DO UPDATE SET
          "calls"=CASE WHEN "AiUsage"."day"=EXCLUDED."day" THEN "AiUsage"."calls"+1 ELSE 1 END,
          "day"=EXCLUDED."day"
      WHERE "AiUsage"."day"<>EXCLUDED."day" OR "AiUsage"."calls"<${assistant.daily}`;
    if (!calls) throw new HttpException("Daily limit", 429);
  });
  try {
    if ("profile" in input)
      return {
        focus: focusSchema.parse(await assistant.review!(input.profile)),
      };
    return {
      suggestion: suggestionSchema.parse(
        await assistant.classify(input.description),
      ),
    };
  } catch {
    throw new ServiceUnavailableException();
  }
}
