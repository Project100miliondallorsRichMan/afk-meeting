import { NextResponse } from "next/server";
import { calculateMeetingCost, validateJudgeInput } from "@/lib/cost";
import { judgeMeetingWithAI } from "@/lib/judge";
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
    console.error("[/api/judge] AI error:", error);
    return NextResponse.json(
      {
        error:
          "AI 판정 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 500 }
    );
  }
}
