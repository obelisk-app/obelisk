/** Only the current app recordings have separate builds for each language. */
export function landingMedia(path: string, locale: string): string {
  if (locale !== 'es' && locale !== 'pt') return path;
  return path.replace(/^\/landing\/(?=(relay-switcher|plaza|desktop-end|mobile-chat|night|pocket)\.)/, `/landing/${locale}/`);
}
