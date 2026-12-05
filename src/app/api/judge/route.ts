import { NextResponse } from "next/server";
import { calculateMeetingCost, validateJudgeInput } from "@/lib/cost";
import { judgeMeetingWithAI, ruleBasedFallbackJudge } from "@/lib/judge";
import type { JudgeResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "올바른 JSON 형식으로 요청해 주세요." },
      { status: 400 }
    );
  }

  const validation = validateJudgeInput(body);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const cost = calculateMeetingCost({
    attendees: input.attendees,
    hourlyWage: input.hourlyWage,
    durationMin: input.durationMin,
  });

  try {
    const aiResult = await judgeMeetingWithAI(input);
    const response: JudgeResponse = {
      verdict: aiResult.verdict,
      reason: aiResult.reason,
      cost,
      draft: aiResult.draft,
    };
    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    console.error("[/api/judge] unexpected error, using rule fallback:", error);
    const fallbackResult = ruleBasedFallbackJudge(input);
    const response: JudgeResponse = {
      verdict: fallbackResult.verdict,
      reason: fallbackResult.reason,
      cost,
      draft: fallbackResult.draft,
    };
    return NextResponse.json(response, { status: 200 });
  }
}
