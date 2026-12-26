export interface WinterPromptEngineOptions {
  getActive: () => boolean;
  getWinterEnabled: () => boolean;
}

export function mountWinterPromptEngine(
  options: WinterPromptEngineOptions
): (() => void) | undefined;
