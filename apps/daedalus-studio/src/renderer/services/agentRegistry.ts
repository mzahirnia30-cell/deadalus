// DAEDALUS Agent Team - every skill in this repo becomes a dedicated agent.
// UI-audit agents run REAL deterministic audits against the live DOM. MCP agents
// delegate to the real MCP servers in this repo (stdio JSON-RPC via main).

export type AgentKind = 'dom-audit' | 'mcp' | 'analysis' | 'provider-audit' | 'code';

export interface AgentStep {
  title: string;
  action: string;
  /** 'code' agents: the REAL shell command this step runs (main-process sys:exec).
   * Empty/absent = an observation step (no command, reports `action` text). */
  cmd?: string;
}

export interface AgentDefinition {
  id: string;
  name: string;
  source: string;
  kind: AgentKind;
  icon: string;
  color: string;
  mission: string;
  plan: AgentStep[];
  auditId?: 'accessibility' | 'colors' | 'typography' | 'layout' | 'ui-polish' | 'writing' | 'interface';
  mcpServer?: string;
  mcpTool?: string;
  mcpArgsHint?: string;
  /** Real arguments passed to mcpTool on the execute step. Data-driven so the
   *  store never hardcodes per-agent knowledge (that broke the Run button). */
  mcpArgs?: Record<string, unknown>;
  enabled: boolean;
}

export const AGENT_TEAM: AgentDefinition[] = [
  {
    id: 'better-accessibility',
    name: 'Accessibility Agent',
    source: '.agents/skills/better-accessibility',
    kind: 'dom-audit',
    icon: 'A11Y',
    color: '#34c759',
    mission: 'Make every screen usable without seeing it: keyboard, focus, ARIA, non-color state.',
    plan: [
      { title: 'Scan interactive elements', action: 'Find every button, input, link and control in the current DOM' },
      { title: 'Check accessible names', action: 'Flag controls with no text content and no aria-label' },
      { title: 'Check form labeling', action: 'Flag inputs without an associated label or aria-label' },
      { title: 'Check color-only state', action: 'Flag status indicators that rely on color alone (no shape/text)' },
      { title: 'Report with fixes', action: 'Emit findings ordered by severity with the exact selector to fix' },
    ],
    auditId: 'accessibility',
    enabled: true,
  },
  {
    id: 'better-colors',
    name: 'Color System Agent',
    source: '.agents/skills/better-colors',
    kind: 'dom-audit',
    icon: 'CLR',
    color: '#0071e3',
    mission: 'Keep the palette semantic, contrast-safe and consistent with the token system.',
    plan: [
      { title: 'Collect rendered colors', action: 'Read computed color/background of every visible element' },
      { title: 'Compute WCAG contrast', action: 'Real luminance math; flag pairs below 4.5:1 (3:1 large text)' },
      { title: 'Detect token drift', action: 'Flag colors that are not part of the tailwind token set' },
      { title: 'Suggest token fixes', action: 'Propose the nearest compliant token for each violation' },
    ],
    auditId: 'colors',
    enabled: true,
  },
  {
    id: 'better-typography',
    name: 'Typography Agent',
    source: '.agents/skills/better-typography',
    kind: 'dom-audit',
    icon: 'TYPO',
    color: '#5ac8fa',
    mission: 'Enforce a disciplined type scale: sizes, weights, line-height and truncation.',
    plan: [
      { title: 'Inventory font sizes', action: 'Read computed font-size of all text nodes; build the scale histogram' },
      { title: 'Check scale discipline', action: 'Flag one-off sizes outside the token scale' },
      { title: 'Check line-height', action: 'Flag body text with line-height below 1.4' },
      { title: 'Check tiny text', action: 'Flag rendered text below 12px' },
    ],
    auditId: 'typography',
    enabled: true,
  },
  {
    id: 'better-layout',
    name: 'Layout Agent',
    source: '.agents/skills/better-layout',
    kind: 'dom-audit',
    icon: 'LAY',
    color: '#ff9500',
    mission: 'Group with space, not lines: alignment, overflow, spacing rhythm, squeeze.',
    plan: [
      { title: 'Detect horizontal overflow', action: 'Flag any element wider than the viewport' },
      { title: 'Check spacing rhythm', action: 'Sample paddings/gaps; flag values far off the 4px grid' },
      { title: 'Check squeeze points', action: 'Flag text containers narrower than 200px (cramped reads)' },
    ],
    auditId: 'layout',
    enabled: true,
  },
  {
    id: 'better-ui',
    name: 'UI Polish Agent',
    source: '.agents/skills/better-ui',
    kind: 'dom-audit',
    icon: 'UI',
    color: '#af52de',
    mission: 'Concentric radii, optical alignment, hit areas and surface depth done right.',
    plan: [
      { title: 'Check hit areas', action: 'Flag interactive elements smaller than 28x28 px' },
      { title: 'Check radius nesting', action: 'Flag nested rounded corners that are not concentric' },
      { title: 'Check icon consistency', action: 'Flag mixed icon sizing within the same toolbar row' },
    ],
    auditId: 'ui-polish',
    enabled: true,
  },
  {
    id: 'better-writing',
    name: 'Writing Agent',
    source: '.agents/skills/better-writing',
    kind: 'dom-audit',
    icon: 'TXT',
    color: '#ff3b30',
    mission: 'Interface copy that is clear, consistent and human: labels, empty states, errors.',
    plan: [
      { title: 'Collect UI strings', action: 'Read visible labels, buttons, headings, empty states' },
      { title: 'Check capitalization', action: 'Flag inconsistent Title case vs sentence case between siblings' },
      { title: 'Check error quality', action: 'Flag error messages without a next action' },
    ],
    auditId: 'writing',
    enabled: true,
  },
  {
    id: 'interface-review',
    name: 'Interface Review Agent',
    source: '.agents/skills/interface-review + better-interface',
    kind: 'dom-audit',
    icon: 'REV',
    color: '#1d1d1f',
    mission: 'The combined review: runs all six audits and produces one prioritized report.',
    plan: [
      { title: 'Run all audits', action: 'Execute a11y + colors + typography + layout + ui-polish + writing' },
      { title: 'Deduplicate findings', action: 'Merge repeated findings across audits by selector' },
      { title: 'Produce scorecard', action: 'Per-category 0-100 score plus the top fixes overall' },
    ],
    auditId: 'interface',
    enabled: true,
  },
  {
    id: 'break',
    name: 'Break Agent',
    source: '.agents/skills/break',
    kind: 'analysis',
    icon: 'BRK',
    color: '#ff9500',
    mission: 'Stress one screen in every state until something breaks: overflow, empty, extreme input.',
    plan: [
      { title: 'Pick the target', action: 'Take the active route as the component under test' },
      { title: 'Probe live DOM', action: 'Insert extreme-length strings into visible inputs and read layout reaction' },
      { title: 'Report breakage', action: 'List every observed overflow/clip with the triggering input' },
    ],
    enabled: true,
  },
  {
    id: 'explain-interface',
    name: 'Explain Agent',
    source: '.agents/skills/explain-interface',
    kind: 'analysis',
    icon: 'EXP',
    color: '#86868b',
    mission: 'Document how a screen is built: structure, components, data flow, state ownership.',
    plan: [
      { title: 'Map the tree', action: 'Walk the DOM into an outline of sections and controls' },
      { title: 'Identify stores', action: 'Name the zustand stores backing each visible region' },
      { title: 'Trace data flow', action: 'State which IPC handlers feed each store' },
    ],
    enabled: true,
  },
  {
    id: 'variant',
    name: 'Variant Agent',
    source: '.agents/skills/variant',
    kind: 'analysis',
    icon: 'VAR',
    color: '#34c759',
    mission: 'Generate structurally different alternatives for a component, not color twists.',
    plan: [
      { title: 'Identify the component', action: 'Take the requested component and its current markup' },
      { title: 'Propose structures', action: 'List 3 structurally different layouts (list vs cards vs table)' },
      { title: 'Recommend', action: 'Pick a winner with the reason, as implementable markup notes' },
    ],
    enabled: true,
  },

  // ---------------- MCP-backed agents (real MCP servers in this repo) ----------------
  {
    id: 'architecture-mcp-agent',
    name: 'Architecture MCP Agent',
    source: 'architecture-mcp (14 tools)',
    kind: 'mcp',
    icon: 'ARC',
    color: '#0071e3',
    mission: 'Concept generation, floor plans, materials, lighting, cost and sustainability via the architecture-mcp server.',
    plan: [
      { title: 'Start/attach server', action: 'Launch architecture-mcp over stdio JSON-RPC (npx architecture-mcp)' },
      { title: 'List tools', action: 'Confirm all 14 tools are exposed' },
      { title: 'Run concept generation', action: 'Call generate_3d_concept / create_floor_plan with the user brief' },
      { title: 'Run analysis tools', action: 'cost_estimate + sustainability_analysis on the same brief' },
      { title: 'Merge the deliverable', action: 'Combine tool outputs into one client-ready markdown document' },
    ],
    mcpServer: 'architecture-mcp',
    mcpTool: 'generate_3d_concept',
    mcpArgsHint: 'description=<project brief>',
    mcpArgs: { description: 'Contemporary residential villa, 250 m2 gross, two storeys, brick and concrete, flat roof, large south glazing' },
    enabled: true,
  },
  {
    id: 'ml-systems-agent',
    name: 'ML Systems Agent',
    source: 'training/ml-systems-mcp (7 tools)',
    kind: 'mcp',
    icon: 'ML',
    color: '#af52de',
    mission: 'QLoRA memory estimation, config optimization, quantization comparison and CS249r guidance.',
    plan: [
      { title: 'Start/attach server', action: 'Launch python server.py over stdio JSON-RPC' },
      { title: 'Confirm the 7 tools', action: 'estimate_qlora_memory, optimize_training_config, compare_quantization, estimate_kv_cache, roofline_analysis, generate_benchmark_plan, cs249r_chapter_guide' },
      { title: 'Run the requested tool', action: 'Execute with the user arguments (e.g. model params, GPU)' },
      { title: 'Format the result', action: 'Render the numeric result with assumptions stated' },
    ],
    mcpServer: 'ml-systems-mcp',
    mcpTool: 'estimate_qlora_memory',
    mcpArgsHint: 'model=Qwen3.5-9B gpu=RTX5060-8.5GB',
    mcpArgs: {
      gpu_name: 'rtx_5060_laptop',
      model_size_b: 9.0,
      lora_r: 16,
      seq_len: 2048,
      batch_size: 1,
      grad_accum: 8,
      use_gradient_checkpointing: true,
    },
    enabled: true,
  },
  {
    id: 'revit-agent',
    name: 'Revit Agent',
    source: 'mcp-servers-for-revit',
    kind: 'mcp',
    icon: 'RVT',
    color: '#ff3b30',
    mission: 'Design in Revit: turn a project brief into a real massing model - levels, shell walls, floor slabs and zoned rooms - executed through the mcp-servers-for-revit bridge.',
    plan: [
      { title: 'Check the bridge', action: 'Revit 2026 must be open on a project with the mcp-servers-for-revit plugin loaded (ribbon tab). The Node MCP server talks WebSocket to the plugin on port 8083.' },
      { title: 'Parse the brief', action: 'Run the deterministic revitPipeline engine: building type, storeys, gross area, footprint, per-storey room zones - no AI provider needed.' },
      { title: 'Generate the command plan', action: 'create_level (storey heights), create_line_based_element (shell walls in mm coordinates), create_surface_based_element (floor slabs), create_room (zoned enclosed spaces).' },
      { title: 'Shape the payloads', action: 'Every tool takes a batch data array; omit typeId to fall back to the project default Wall/Floor/Room types.' },
      { title: 'Execute and observe', action: 'Run steps over MCP one by one, then analyze_model_statistics to read what was actually built.' },
      { title: 'Report the boundary', action: 'Per-room partitions are a later phase - each storey is zoned into two enclosed spaces by one partition wall.' },
    ],
    mcpServer: 'revit-mcp',
    mcpTool: 'say_hello',
    mcpArgs: {},
    mcpArgsHint: 'brief to plan; each step batches data arrays (mm units); typeId optional (default types)',
    enabled: true,
  },
  {
    id: 'architect-agent',
    name: 'Architect Agent',
    source: 'revit-design-mcp (prompt-to-design engine)',
    kind: 'mcp',
    icon: 'ARC',
    color: '#5ac8fa',
    mission: 'Act as the studio architect: read a natural-language brief (Persian or English), produce a scored concept - massing variant, per-floor layout, facade, structural grid - and hand the studio an executable Revit plan.',
    plan: [
      { title: 'Read the brief', action: 'Parse FA/EN prompt: building type, rooms with counts, gross/site area, storeys, style words - regex engine, no provider needed.' },
      { title: 'Think like an architect', action: 'Stack the program: day/public zones ground-up, night zones top-down; pick a massing variant (bar/L/U/courtyard/tower/terraced) seeded for creativity.' },
      { title: 'Score the concept', action: 'Critique compactness, daylight, circulation efficiency and program fit; the winner variant is explained in one honest line per criterion.' },
      { title: 'Draw the plan', action: 'Shelf-pack real room rectangles per floor (x/y/w/h in meters), corridor spine, envelope swept to a near-square plate.' },
      { title: 'Plan Revit commands', action: 'create_grid (flat schema), create_level, chunked slabs/shell/partitions/rooms (<=5 items per call), analyze_model_statistics.' },
      { title: 'Execute or hand off', action: 'Run live via revit-mcp bridge (WS 8083, Revit 2026) or return executableSteps for the Prompt to Revit tab.' },
    ],
    mcpServer: 'revit-design-mcp',
    mcpTool: 'design_from_prompt',
    mcpArgsHint: '{ prompt, seed?, variant? } - deterministic per seed; returns parsed spec, scored concept, SVG previews and executableSteps',
    mcpArgs: {
      prompt: 'ویلا دوطبقه ۲۵۰ متر با ۳ اتاق خواب، آشپزخانه، نشیمن، استخر',
      seed: 7,
    },
    enabled: true,
  },
  {
    id: 'tenjin-agent',
    name: 'Tenjin Reference Agent',
    source: 'skill: tenjin-business-center (archdaily 1184460)',
    kind: 'mcp',
    icon: 'TJ2',
    color: '#30d158',
    mission: 'Rebuild Tenjin Business Center II (OMA / Shohei Shigematsu, Fukuoka 2026) inside Revit from the verified dataset: 7x9 structural grid, 20 datum levels B2-F18, podium+tower massing with street retreat and pixelated base, program rooms named from the real stack.',
    plan: [
      { title: 'Load the skill data', action: 'Read .agents/skills/tenjin-business-center/data/tenjin-ii.json - facts, program stack (B2 gourmet street .. F18 offices), design moves.' },
      { title: 'Check the bridge', action: 'Revit 2026 open with the MCP plugin (auto-starts, WebSocket 8083). Studio talks revit-mcp -> plugin -> live model.' },
      { title: 'Generate the plan', action: 'Deterministic tenjinPipeline: create_grid, create_level x20, slabs (podium 45x71 / tower 42x58 offset 3,6.5 m), 800 mm steel columns, shell walls with 2 m pixel steps, program rooms, partitions.' },
      { title: 'Execute', action: 'Run each step over revit-mcp; batch data arrays, mm units, typeId omitted for project defaults.' },
      { title: 'Verify + report', action: 'analyze_model_statistics for evidence; state honest carve-outs: Accelarium voids, curtain-wall mullions, planted platforms, interior materials.' },
    ],
    mcpServer: 'revit-mcp',
    mcpTool: 'analyze_model_statistics',
    mcpArgsHint: 'no args - verification step; geometry steps carry batch data arrays',
    enabled: true,
  },

  // ------------- Architect-DNA agents (skill: .agents/skills/architect-dna/*) -------------
  // Each runs the REAL design engine through revit-design-mcp with a Persian
  // brief + architect param; the DNA shapes facade, walls and massing, and the
  // executable plan flows into Revit through the one bridge (WS 8083).
  ...[
    { id: 'ando', name: 'Tadao Ando', fa: 'ویلا دوطبقه ۲۵۰ متر با ۳ اتاق خواب و حیاط مرکزی، بتن اکسپوز، نور کنترل‌شده', color: '#8e8e93' },
    { id: 'hadid', name: 'Zaha Hadid', fa: 'مرکز فرهنگی سیال سه طبقه ۹۰۰ متر با تالار و گالری، فرم منحنی آینده‌نگر', color: '#ff2d55' },
    { id: 'koolhaas', name: 'OMA / Koolhaas', fa: 'برج اداری ۸ طبقه ۳۰۰۰ متر با لابی، کافه و ۱۰ دفتر، پرده شیشه‌ای برنامه‌محور', color: '#0a84ff' },
    { id: 'sanaa', name: 'SANAA', fa: 'گالری هنری یک طبقه ۵۰۰ متر با ۴ تالار نمایش و کافه، سپید و شفاف', color: '#5ac8fa' },
    { id: 'siza', name: 'Álvaro Siza', fa: 'خانه ساحلی دو طبقه ۲۰۰ متر با ۳ خواب، سفیدکاری و نور بریده', color: '#ffd60a' },
    { id: 'foster', name: 'Norman Foster', fa: 'ساختمان اداری ۵ طبقه ۲۰۰۰ متر با آتریوم و ۸ جلسات، های‌تک شیشه‌ای', color: '#64d2ff' },
  ].map((arch) => ({
    id: 'architect-dna-' + arch.id,
    name: arch.name + ' Agent',
    source: '.agents/skills/architect-dna/' + arch.id,
    kind: 'mcp' as const,
    icon: 'DNA',
    color: arch.color,
    mission: 'Generate a concept in the real doctrine of ' + arch.name + ' (Pritzker DNA: facade, massing bias, wall type, light) and hand the studio an executable Revit plan.',
    plan: [
      { title: 'Load the DNA skill', action: 'Read .agents/skills/architect-dna/' + arch.id + ' - facade system, massing bias, wall type, light strategy, key works.' },
      { title: 'Attach the design engine', action: 'revit-design-mcp over stdio JSON-RPC; 4 tools incl. list_architects.' },
      { title: 'Design with the DNA', action: 'Call design_from_prompt with a Persian brief and architect=' + arch.id + '; DNA forces facade + envelope ratio + massing bias and re-packs rooms.' },
      { title: 'Score + critique', action: 'Read the DNA critique line: compactness, daylight, circulation, program fit.' },
      { title: 'Hand off to Revit', action: 'executableSteps (grid, levels, slabs, shell, partitions, rooms) flow into Revit 2026 via the bridge (WS 8083).' },
    ],
    mcpServer: 'revit-design-mcp',
    mcpTool: 'design_from_prompt',
    mcpArgsHint: 'Persian brief + architect DNA; returns scored concept with architectDna and executableSteps',
    mcpArgs: { prompt: arch.fa, architect: arch.id, seed: 7 },
    enabled: true,
  })),

  // ------------- API-integration agent (skill: .agents/skills/api-integration) -------------
  // Runs the MIT-derived doctrine for real: credential recognition, live
  // capability discovery and honest connectivity per configured provider.
  {
    id: 'api-integration',
    name: 'API Integration Agent',
    source: 'skill: api-integration (MIT 6.031 / 6.824)',
    kind: 'provider-audit',
    icon: 'API',
    color: '#0071e3',
    mission: 'Audit every configured AI provider against the API-integration doctrine: credential shape recognized on sight, live capability discovery, honest connectivity verdicts — never a fake PASS.',
    plan: [
      { title: 'Enumerate providers', action: 'Read enabled providers from settings - never scan the filesystem for credentials.' },
      { title: 'Recognize credentials', action: 'Check each key against the prefix table (crsr_ -> Cursor); flag keys with no known prefix.' },
      { title: 'Discover capabilities', action: 'Fetch the live model catalog per provider (ai:list-models) - count models, never print key material.' },
      { title: 'Verify connectivity', action: 'Run the real connection test per provider; record latency or the exact failure.' },
      { title: 'Report the matrix', action: 'One line per provider: type, key shape, models found, connectivity. Unverifiable rows are reported, never skipped.' },
    ],
    enabled: true,
  },

  // ------------- Skill-analysis agents (deterministic checks on the active concept) -------------
  {
    id: 'skill-floor-plan',
    name: 'Floor Plan Agent',
    source: '.agents/skills/design-floor-plan',
    kind: 'analysis',
    icon: 'PLAN',
    color: '#30d158',
    mission: 'Apply the floor-plan skill to the active concept: zoning (arrival/public/service/private), adjacency, circulation as a room not residue.',
    plan: [
      { title: 'Check zoning pairs', action: 'Day zones (living/dining/kitchen) ground-adjacent; night zones (bedroom/bath) stacked away from arrival.' },
      { title: 'Check adjacency', action: 'kitchen-dining adjacent, bath-bedroom proximity, entry never dumping into a bed.' },
      { title: 'Check circulation', action: 'Corridor share below 15% and a readable entry-to-living path.' },
      { title: 'Emit plan findings', action: 'Ordered findings with the zone/room names to fix.' },
    ],
    enabled: true,
  },
  {
    id: 'skill-facade-elevation',
    name: 'Facade Agent',
    source: '.agents/skills/design-facade-elevation',
    kind: 'analysis',
    icon: 'FAC',
    color: '#ff9500',
    mission: 'Apply the facade-elevation skill: opening ratio consistency between facade style and window plan, structural grid rhythm, honest material tags.',
    plan: [
      { title: 'Read the facade system', action: 'Style + openness from the active concept (architect DNA when present).' },
      { title: 'Check window density', action: 'Windows per shell edge vs facade openness (0.18 solid .. 0.72 glazed).' },
      { title: 'Check rhythm', action: 'Opening spacing against the structural grid (xCount/yCount).' },
      { title: 'Emit facade findings', action: 'Per-edge findings with the ratio the elevation should hit.' },
    ],
    enabled: true,
  },
  {
    id: 'skill-orchestration',
    name: 'Orchestration Agent',
    source: '.agents/skills/design-orchestration',
    kind: 'analysis',
    icon: 'ORCH',
    color: '#af52de',
    mission: 'Apply the orchestration skill: route the current design task to the right specialists (massing, materials, fenestration, plans) and sequence their phases.',
    plan: [
      { title: 'Identify the design phase', action: 'Massing vs interior vs detailing from the active concept state.' },
      { title: 'Assign specialist roles', action: 'Map to the skill matrix: massing lead, materials, fenestration, plans composer.' },
      { title: 'Sequence the writes', action: 'Phase 1 (software base) before Phase 2 (architecture); no conflicting writes.' },
      { title: 'Emit the run order', action: 'One ordered checklist of agents with their owned writes.' },
    ],
    enabled: true,
  },

  // ------------- Code agents (real shell commands via the main process) -------------
  {
    id: 'csharp-fullstack',
    name: 'C# Fullstack Agent',
    source: '.agents/skills/csharp-fullstack-revit',
    kind: 'code',
    icon: 'C#',
    color: '#68217A',
    mission: 'Fullstack C# for the Revit bridge: prove the toolchain, run the real dotnet build, honest test status (NO_TEST_PROJECT ≠ pass), quote compiler output verbatim.',
    plan: [
      { title: 'Prove the toolchain', action: 'dotnet SDK version, reported exactly as printed', cmd: 'dotnet --version' },
      { title: 'Build the Revit plugin', action: 'dotnet build DaedalusBIMBridge — exit code + first errors verbatim', cmd: 'dotnet build ..\\..\\daedalus-bim-studio\\revit-plugin\\DaedalusBIMBridge.csproj -v q --nologo' },
      { title: 'Test status (honest)', action: 'Run dotnet test only when a *Test*.csproj exists; otherwise NO_TEST_PROJECT — a skip is never a pass', cmd: 'powershell -NoProfile -Command "$p = Get-ChildItem -Recurse ..\\..\\daedalus-bim-studio -Filter *Test*.csproj -ErrorAction SilentlyContinue; if ($p) { foreach ($t in $p) { dotnet test $t.FullName -v q --nologo } } else { Write-Output \'NO_TEST_PROJECT: no *Test*.csproj under daedalus-bim-studio - dotnet test skipped, NOT a pass\' }"' },
      { title: 'Report the matrix', action: 'One row per step: command, exit code, first 3 error/warning lines. Unverified in-app Revit load is labeled unverified.' },
    ],
    enabled: true,
  },
];

export function getAgent(id: string): AgentDefinition | undefined {
  return AGENT_TEAM.find((a) => a.id === id);
}
