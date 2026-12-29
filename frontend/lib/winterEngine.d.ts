export interface WinterPromptEngineOptions {
  getActive: () => boolean;
  getWinterEnabled: () => boolean;
  onRefresh?: (refresh: () => void) => void;
}

export function mountWinterPromptEngine(
  options: WinterPromptEngineOptions
): (() => void) | undefined;
