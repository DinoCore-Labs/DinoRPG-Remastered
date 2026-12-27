import de from './de.json' with { type: 'json' };
import en from './en.json' with { type: 'json' };
import es from './es.json' with { type: 'json' };
import fr from './fr.json' with { type: 'json' };

export const catalogs = { fr, en, es, de } satisfies Record<string, typeof fr>;
export function language(locale?: string | null) {
	const base = locale?.toLowerCase().split('-')[0];
	return base === 'en' || base === 'es' || base === 'de' ? base : 'fr';
}
export const messages = (locale?: string | null) => catalogs[language(locale)];
export const shared = messages(process.env.BOT_PUBLIC_LOCALE);

export function translations(key: keyof typeof fr) {
	return { 'en-US': en[key], 'en-GB': en[key], 'es-ES': es[key], 'es-419': es[key], de: de[key] };
}
