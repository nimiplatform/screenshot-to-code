export const editorLanguage = navigator.language.startsWith('zh') ? 'zh' : 'en';

export function editorText(en: string, zh: string) {
  return editorLanguage === 'zh' ? zh : en;
}
