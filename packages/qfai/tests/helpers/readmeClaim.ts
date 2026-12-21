/**
 * The README checks of the operating model: the free-text entry comes first, and no step has the
 * operator typing a stage.
 */

/** The body of the `## <heading>` section, up to the next level-2 heading; `undefined` if absent. */
export function section(readme: string, heading: string): string | undefined {
  const lines = readme.split("\n");
  const start = lines.findIndex(
    (line) => line === `## ${heading}` || line.startsWith(`## ${heading} (`),
  );
  if (start < 0) return undefined;
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n");
}

const OPERATING_MODEL = "Operating model";

// The participant aliases a sequence diagram labels as the operator.
function operatorAliases(diagram: string): string[] {
  return [...diagram.matchAll(/^participant (\S+) as (?:Operator|User)\b/gm)].flatMap(
    (match) => match[1] ?? [],
  );
}

/**
 * Every step of the operating-model sequence diagram and of the quick start in which the
 * operator types a `/qfai-*` stage.
 */
export function typedStageSteps(readme: string): string[] {
  const model = section(readme, OPERATING_MODEL) ?? "";
  const diagrams = [...model.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((match) => match[1] ?? "");
  const fromDiagram = diagrams.flatMap((diagram) => {
    const aliases = operatorAliases(diagram);
    return diagram
      .split("\n")
      .filter(
        (line) => aliases.some((alias) => line.startsWith(`${alias}-`)) && line.includes("/qfai-"),
      );
  });
  const quickStart = (section(readme, "Quick start") ?? "")
    .split("\n")
    .filter((line) => /^(\d+\.|-) /.test(line) && line.includes("/qfai-"));
  return [...fromDiagram, ...quickStart];
}

// The phrase each region of the README introduces the free-text entry with.
export const FREE_TEXT_ENTRY = "in your own words";

/** The regions whose first mention of a `/qfai-*` stage comes before the free-text entry. */
export function stageFirstRegions(readme: string): string[] {
  const intro = readme.split("\n## ")[0] ?? "";
  const regions: Record<string, string> = {
    introduction: intro,
    [OPERATING_MODEL]: section(readme, OPERATING_MODEL) ?? "",
    "Quick start": section(readme, "Quick start") ?? "",
  };
  return Object.entries(regions)
    .filter(([, text]) => {
      const entry = text.indexOf(FREE_TEXT_ENTRY);
      const stage = text.search(/\/qfai-(?!run\b)/);
      return entry < 0 || (stage >= 0 && stage < entry);
    })
    .map(([name]) => name);
}
