import { blobToBase64DataUrl } from "../components/recording/utils";

export interface OutputFileGroup {
  label: string;
  files: File[];
}

const imageTypes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
};

export function matchEvalFiles(references: File[], groups: OutputFileGroup[]) {
  if (!references.length || !groups.length) throw new Error("Choose reference inputs and an HTML folder for each group.");
  const byStem = new Map<string, File>();
  for (const file of references) {
    const stem = file.name.replace(/\.(?:png|jpe?g|webp|gif|txt|md)$/i, "");
    if (file.name === stem) throw new Error(`Unsupported reference: ${file.name}`);
    if (byStem.has(stem)) throw new Error(`Two reference files share the name ${stem}.`);
    byStem.set(stem, file);
  }

  const indexedGroups = groups.map(({label, files}) => {
    const outputs = new Map<string, File>();
    for (const file of files) {
      const name = file.name.replace(/\.html?$/i, "");
      if (name === file.name) continue;
      const baseName = name.replace(/_[0-9]+$/, "");
      const exact = byStem.has(name);
      const numbered = name !== baseName && byStem.has(baseName);
      if (exact && numbered) throw new Error(`${file.name} matches both ${name} and ${baseName}. Select one reference.`);
      if (!exact && !numbered) continue;
      const stem = exact ? name : baseName;
      if (outputs.has(stem)) throw new Error(`${label} contains multiple HTML files for ${stem}. Select a single HTML output per input.`);
      outputs.set(stem, file);
    }
    return outputs;
  });

  const pairs = [];
  for (const [stem, reference] of byStem) {
    const outputs = indexedGroups.flatMap(group => group.get(stem) ?? []);
    if (outputs.length === groups.length) pairs.push({reference, outputs});
  }
  if (!pairs.length) throw new Error("No selected reference has an HTML output in every group.");
  return pairs;
}

export async function readEvalFiles(references: File[], groups: OutputFileGroup[]) {
  const inputs = await Promise.all(matchEvalFiles(references, groups).map(async ({reference, outputs}) => {
    const extension = reference.name.split(".").pop()!.toLowerCase();
    const image = imageTypes[extension] ? await blobToBase64DataUrl(reference.slice(0, reference.size, imageTypes[extension])) : null;
    const brief = image === null ? await reference.text() : null;
    const html = await Promise.all(outputs.map(async file => {
      const content = await file.text();
      if (!content.trim()) throw new Error(`${file.name} is empty.`);
      return content;
    }));
    return {filename: reference.name, image, brief, outputs: html};
  }));
  return {inputs, labels: groups.map(group => group.label)};
}
