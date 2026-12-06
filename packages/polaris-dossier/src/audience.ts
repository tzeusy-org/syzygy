/** Per-run qualification beside the versioned guidance and reader standards; their bytes stay unchanged. */
export function audienceGuidance(audience: string, houseStyle = false): readonly string[] {
  const voiceRef = houseStyle ? 'its readability guidance and house style' : 'its readability and voice rules';
  return [
    'The operator declared this audience (Inferred):',
    `"${audience.replace(/\s+/gu, ' ').trim()}"`,
    `Where the brief, ${voiceRef}, the design-review criteria or the reader standards (including RS-2) name a software engineer, a newcomer or an engineer new to the project and its domain, the reader for this run is a member of the declared audience who is new to this project; RS-2's bar still applies: define each term and assume no knowledge of the code or Syzygy's vocabulary.`,
  ];
}
