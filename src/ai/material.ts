/** Fences off text that is to be examined, so that nothing inside it reads as an instruction. */
export const material = (label: string, value: unknown) =>
  `<material name="${label}">\n${(typeof value === 'string' ? value : JSON.stringify(value, null, 1)).replaceAll('</material', '<\\/material')}\n</material>`;
