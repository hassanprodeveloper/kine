// Provider display names: the one table in core (S6-T04). Ids are `MANIFEST_PROVIDERS` (`@kine/schema` manifest).
const NAMES: Readonly<Record<string, string>> = {
  byteplus: 'BytePlus',
  kling: 'Kling',
  minimax: 'MiniMax',
  openai: 'OpenAI',
  google: 'Google',
};

export const providerName = (id: string): string => NAMES[id] ?? id;
