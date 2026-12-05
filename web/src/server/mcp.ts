import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { QUIZ_MAX, QUIZ_MIN } from "@/lib/quiz";
import { formatUnits, isAddress, type Address } from "viem";
import { z } from "zod";
import { kalibraPoolAbi } from "@/lib/abi";
import { POOL, publicClient } from "./chain";
import { listPools, getPoolSummary, type PoolSummary } from "./pools";
import { db } from "./store";
import { getGithubLink } from "./github";
import { getOrcidLink } from "./orcid";
import { payoutFor } from "./settle";
import { MAX_CHECKS, MAX_TASKS, toDraft } from "./assistant";
import { saveDraft } from "./drafts";

import { EXPLORER, NETWORK_LABEL } from "@/lib/chain";
const usd = (v: string | bigint) => Number(formatUnits(BigInt(v), 6));

const INSTRUCTIONS = `Kalibra is a marketplace for expert AI feedback (RLHF preference data) on Avalanche Fuji testnet, paid in Circle test USDC.
Companies lock a USDC budget in an escrow contract and upload pairwise comparison tasks. Experts stake USDC to join, pick the better of two model responses, and claim payouts from on-chain Merkle roots. Hidden check tasks with a known answer slash experts who answer at random.

This server can read projects and an expert's positions, and it can draft a project. It cannot move funds or sign anything: funding a project, staking, submitting answers and claiming are done by the user in the browser with their own wallet. When you draft a project, give the user the review link it returns.`;

function project(p: PoolSummary, now: number) {
  const open = !p.closed && now < p.endTime;
  return {
    id: p.id,
    title: p.listing?.title ?? `Pool #${p.id}`,
    company: p.listing?.companyName ?? null,
    category: p.listing?.category ?? null,
    status: p.closed ? "closed" : open ? "open" : now < p.closesAt ? "final review" : "ended",
    pay_per_answer_usdc: usd(p.ratePerTask),
    budget_left_usdc: usd(p.budget),
    claimed_usdc: usd(p.claimed),
    expert_stake_usdc: usd(BigInt(p.minStake) > 0n ? p.minStake : "1000000"),
    tasks: p.taskCount,
    experts: p.experts,
    ends_at: new Date(p.endTime * 1000).toISOString(),
  };
}

const text = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });

export function buildMcpServer(origin: string) {
  const server = new McpServer({ name: "kalibra", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "kalibra_overview",
    {
      title: "How Kalibra works",
      description: "Network, contract address, fees, payout rules and the links a user needs. Call this first if you are unsure how Kalibra works.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      text({
        network: `${NETWORK_LABEL}. Test funds only.`,
        escrow_contract: `${EXPLORER}/address/${POOL}`,
        usdc: "Circle test USDC on Fuji, 6 decimals. Faucet: https://faucet.circle.com",
        platform_fee: "2.5% of each project deposit",
        payouts:
          "The operator settles answers into a cumulative Merkle root. The company can veto it during the challenge window; after that each expert claims with a proof.",
        quality: "Check tasks with a committed correct answer. A wrong answer there is not paid. The contract slashes a stake only by its own rule (at least 3 checks recorded, 2 wrong, accuracy under 80%, after a challenge window), and slashed stake never goes back to the company.",
        links: {
          explore: `${origin}/explore`,
          post_project: `${origin}/company/new`,
          earnings: `${origin}/earnings`,
        },
      }),
  );

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description: "Projects with a listing, newest first. Filter by category, free-text query (title, company, description) and whether they still accept experts.",
      inputSchema: {
        query: z.string().max(200).optional().describe("Words to match in title, company, category or description"),
        category: z.string().max(60).optional(),
        open_only: z.boolean().optional().describe("Only projects that accept experts now. Default true."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, category, open_only }) => {
      const now = Math.floor(Date.now() / 1000);
      const q = query?.toLowerCase().trim() ?? "";
      const rows = (await listPools())
        .filter((p) => p.listing)
        .filter((p) => !category || p.listing!.category.toLowerCase() === category.toLowerCase())
        .filter((p) => (open_only ?? true ? !p.closed && now < p.endTime : true))
        .filter((p) => !q || `${p.listing!.title} ${p.listing!.companyName} ${p.listing!.category} ${p.listing!.description}`.toLowerCase().includes(q))
        .map((p) => ({ ...project(p, now), url: `${origin}/explore?pool=${p.id}` }));
      return text({ count: rows.length, projects: rows });
    },
  );

  server.registerTool(
    "get_project",
    {
      title: "Get a project",
      description: "Full listing, payment terms and a few example task prompts for one project. Check-task answers are never revealed.",
      inputSchema: { project_id: z.string().regex(/^\d+$/).describe("Project (pool) id, e.g. \"3\"") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ project_id }) => {
      const now = Math.floor(Date.now() / 1000);
      const count = Number(await publicClient.readContract({ address: POOL, abi: kalibraPoolAbi, functionName: "poolCount" }));
      if (Number(project_id) < 1 || Number(project_id) > count) return { ...text({ error: `No project ${project_id}` }), isError: true };
      const [p, meta] = await Promise.all([getPoolSummary(project_id), db.getMeta(project_id)]);
      return text({
        ...project(p, now),
        description: p.listing?.description ?? null,
        requirements: p.listing?.requirements ?? null,
        veto_window_minutes: Math.round(p.challengeWindow / 60),
        example_prompts: (meta?.tasks ?? []).slice(0, 3).map((t) => t.prompt.slice(0, 300)),
        apply_url: `${origin}/explore?pool=${p.id}`,
      });
    },
  );

  server.registerTool(
    "get_expert_summary",
    {
      title: "Expert summary",
      description:
        "Public profile (with the verified GitHub account and ORCID iD, if linked) and per-project positions of a wallet: stake, earned, claimable now, in the veto window, already claimed and answers submitted.",
      inputSchema: { address: z.string().describe("The expert's 0x wallet address") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ address }) => {
      if (!isAddress(address)) return { ...text({ error: "Not a valid 0x address" }), isError: true };
      const addr = address as Address;
      const now = Math.floor(Date.now() / 1000);
      const pools = await listPools();
      const positions = await Promise.all(
        pools.map(async (p) => {
          const id = BigInt(p.id);
          const [stake, claimed, answers] = await Promise.all([
            publicClient.readContract({ address: POOL, abi: kalibraPoolAbi, functionName: "stakeOf", args: [id, addr] }),
            publicClient.readContract({ address: POOL, abi: kalibraPoolAbi, functionName: "claimedOf", args: [id, addr] }),
            db.getAnswers(p.id, addr),
          ]);
          if (stake === 0n && claimed === 0n && Object.keys(answers).length === 0) return null;
          const pay = await payoutFor(p.id, addr);
          const earned = BigInt(pay.mine?.cumulative ?? "0");
          const pendingVals = pay.pending ? pay.epochs.find((e) => e.root === pay.pending!.root)?.values : undefined;
          const pendingMine = BigInt(pendingVals?.find((v) => v[1].toLowerCase() === addr.toLowerCase())?.[2] ?? "0");
          return {
            project: project(p, now),
            stake_usdc: usd(stake),
            earned_final_usdc: usd(earned),
            claimable_now_usdc: usd(earned > claimed ? earned - claimed : 0n),
            in_veto_window_usdc: usd(pendingMine > earned ? pendingMine - earned : 0n),
            claimed_usdc: usd(claimed),
            answers_submitted: Object.keys(answers).length,
            workspace_url: `${origin}/work/${p.id}`,
          };
        }),
      );
      return text({
        address: addr,
        profile: await db.getProfile(addr),
        github_verified: await getGithubLink(addr).then((g) =>
          g ? { login: g.login, profile_url: g.profileUrl, account_created_at: g.accountCreatedAt, public_repos: g.publicRepos, followers: g.followers } : null,
        ),
        orcid_verified: await getOrcidLink(addr).then((o) => (o ? { orcid: o.orcid, name: o.name, profile_url: o.profileUrl, public_works: o.works } : null)),
        positions: positions.filter(Boolean),
        claim_url: `${origin}/earnings`,
      });
    },
  );

  server.registerTool(
    "create_project_draft",
    {
      title: "Draft a project",
      description: `Drafts a complete project (listing, budget and tasks) and returns a review link. Nothing goes on chain: the user opens the link, reviews and edits every task, then funds it with their own wallet. Write 1-${MAX_TASKS} regular tasks (a realistic prompt and two plausible responses of different quality; the better one must not always be the longer one) and 1-${MAX_CHECKS} check tasks (one clearly correct and one clearly wrong response). Never include personal data or secrets.`,
      inputSchema: {
        title: z.string().min(3).max(120),
        company_name: z.string().min(1).max(80),
        category: z.enum(["Code review", "Smart contracts", "Reasoning", "Safety", "Writing", "Finance", "Legal", "Medical", "Other"]),
        description: z.string().min(10).max(4000).describe("What experts will do, shown on the listing"),
        requirements: z.string().max(2000).optional().describe("Who should apply"),
        pay_mode: z
          .enum(["per_answer", "hourly"])
          .optional()
          .describe("per_answer for quick comparisons; hourly when each task needs several minutes of careful work"),
        rate_per_task_usdc: z.number().positive().max(1000).describe("USDC per accepted answer, or per hour of active work when pay_mode is hourly"),
        budget_usdc: z.number().positive().max(100000).describe("Deposit; 2.5% fee is taken from it"),
        expert_stake_usdc: z.number().min(0).max(1000),
        open_hours: z.number().min(1).max(720),
        tasks: z
          .array(z.object({ prompt: z.string().min(1).max(4000), first_response: z.string().min(1).max(4000), second_response: z.string().min(1).max(4000) }))
          .min(1)
          .max(MAX_TASKS),
        checks: z
          .array(z.object({ prompt: z.string().min(1).max(4000), correct_response: z.string().min(1).max(4000), wrong_response: z.string().min(1).max(4000) }))
          .min(1)
          .max(MAX_CHECKS),
        qualification: z
          .array(z.object({ question: z.string().min(1).max(1000), options: z.array(z.string().min(1).max(300)).min(2).max(4), correct_option: z.number().int().min(0).max(3) }))
          .min(QUIZ_MIN)
          .max(QUIZ_MAX)
          .optional()
          .describe("Unpaid multiple-choice test experts pass before staking, on facts a real expert in this domain knows"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const draft = toDraft(args as unknown as Record<string, unknown>);
      const id = await saveDraft(draft, "mcp");
      return text({
        review_url: `${origin}/company/new?draft=${id}`,
        expires_in_days: 7,
        summary: {
          title: draft.listing.title,
          tasks: draft.tasks.length,
          check_tasks: draft.tasks.filter((t) => t.honeypot).length,
          pay_mode: draft.payMode === "hour" ? "hourly" : "per_answer",
          rate_usdc: Number(draft.ratePerTask),
          budget_usdc: Number(draft.budget),
          qualification_questions: draft.quiz?.questions.length ?? 0,
        },
        next_step: "Ask the user to open review_url, check the tasks and fund the project with their wallet.",
      });
    },
  );

  return server;
}
