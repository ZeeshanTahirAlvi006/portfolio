import { IProfile } from '../types';

const JSON_LD_ID = 'portfolio-jsonld';

function isHttpUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLd(payload: Record<string, unknown>): void {
  let script = document.getElementById(JSON_LD_ID) as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = JSON_LD_ID;
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

export function syncPortfolioSeo(profile: IProfile | null): void {
  if (!profile) return;

  const title = profile.headline
    ? `${profile.fullName} — ${profile.headline}`
    : `${profile.fullName} | Portfolio`;
  const bioSummary = (
    (profile.bioItems || [])
      .map((item) => item.trim())
      .filter(Boolean)
      .join(' • ') ||
    profile.bio ||
    ''
  ).trim();
  const description = (bioSummary || profile.headline || '').trim().slice(0, 160);
  const origin = window.location.origin;
  const canonicalUrl = `${origin}/`;

  document.title = title;

  if (description) {
    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:description', description);
    upsertMeta('name', 'twitter:description', description);
  }

  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:url', canonicalUrl);
  upsertMeta('name', 'twitter:title', title);
  upsertLink('canonical', canonicalUrl);

  const validImage = isHttpUrl(profile.avatarUrl) ? profile.avatarUrl : undefined;
  if (validImage) {
    upsertMeta('property', 'og:image', validImage);
    upsertMeta('name', 'twitter:image', validImage);
  }

  const sameAs = (profile.socialLinks || [])
    .map((link) => link.url)
    .filter((url): url is string => isHttpUrl(url));

  const personNode: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${origin}/#person`,
    name: profile.fullName,
    url: canonicalUrl,
  };

  if (profile.headline) personNode.jobTitle = profile.headline;
  if (bioSummary) personNode.description = bioSummary;
  if (validImage) personNode.image = validImage;
  if (sameAs.length > 0) personNode.sameAs = sameAs;

  upsertJsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        url: canonicalUrl,
        name: profile.fullName,
      },
      personNode,
    ],
  });
}
