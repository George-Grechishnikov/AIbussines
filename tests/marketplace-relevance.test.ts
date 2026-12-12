import { describe, expect, it, vi } from "vitest";
import { DEMO_INPUT } from "@/shared/contracts";
import { demoContractors } from "@/server/contractors";
import { marketplaceCandidates } from "@/server/marketplace/profiles";
import { matchChatProject } from "@/server/marketplace/passports";
import type { ProjectProfile, ContractorCase } from "@/shared/matching";
import { reviewSchema } from "@/server/marketplace/schemas";

vi.mock("@/server/marketplace/profiles", () => ({ marketplaceCandidates: vi.fn() }));

const project: ProjectProfile = {
  industry: "retail", task: "requests", target: { metric: "timeReduction", percent: 45 },
  requiredSkills: [], requiredIntegrations: [], requireIndustryExperience: false,
  requireSupport: false, allowedFormats: [], minTeamSize: 1, deadlineDays: null,
  dataComplexity: "low", critical: false, sites: 1,
};
const proof: ContractorCase = {
  task: "requests", industry: "retail", experienceVerified: true, verified: false,
  result: { metric: "timeReduction", percent: 70 },
};

async function compare(cases: ContractorCase[], strict = false) {
  const candidate = {
    ...demoContractors[3], setupPrice: 10000, summary: "Работа с заявками",
    contactUrl: "https://example.org/contact", email: "private@example.org", reviewNote: "private",
    payment: "paid", evidenceUrls: ["https://example.org/private"],
  };
  vi.mocked(marketplaceCandidates).mockResolvedValue([
    {...candidate,id:"a",cases:[]}, {...candidate,id:"z",cases},
  ]);
  const response = await matchChatProject({
    input: {...DEMO_INPUT, monthlyVolume:2000}, project: {...project,requireIndustryExperience:strict},
  });
  return response.matches;
}

describe("Подтверждённый опыт в чате", () => {
  it("не даёт отраслевых баллов за другую задачу или неподтверждённое участие", async () => {
    const matches = await compare([{...proof,task:"documents"}, {...proof,experienceVerified:false}]);
    expect(matches.map(item=>item.id)).toEqual(["a","z"]);
    expect(matches[1].score).toBe(matches[0].score);
    expect(matches[1]).toMatchObject({verification:"self_reported",verifiedIndustries:[]});
  });

  it("отделяет подтверждение роли от KPI и раскрывает только публичные сведения", async () => {
    const matches = await compare([proof]);
    expect(matches[0]).toMatchObject({id:"z",verification:"verified_relevant",verifiedCases:0,
      contactUrl:"https://example.org/contact",verifiedIndustries:["retail"]});
    expect(JSON.stringify(matches)).not.toMatch(/private|paid|evidenceUrls|reviewNote|email/);
    expect((await compare([{...proof,verified:true}]))[0].verifiedCases).toBe(1);
  });

  it("при обязательной отрасли требует совпадения отрасли и задачи в одном кейсе", async () => {
    expect(await compare([{...proof,task:"documents"},{...proof,industry:"medicine"}],true)).toEqual([]);
  });

  it("не подтверждает KPI без вклада и требует обоснование отказа", () => {
    const decision = {kind:"case",id:crypto.randomUUID(),revision:1,approve:true,experienceVerified:false,kpiVerified:true};
    expect(reviewSchema.safeParse(decision).success).toBe(false);
    const rejected = {...decision,approve:false,kpiVerified:false};
    expect(reviewSchema.safeParse(rejected).success).toBe(false);
    expect(reviewSchema.safeParse({...rejected,note:"Уточните роль"}).success).toBe(true);
  });
});
