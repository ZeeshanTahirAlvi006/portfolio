export function generateSlug(title: string): string {
  const sanitized = title
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove accents
    .replace(/[^a-z0-9]+/g, '-') // Replace non-alphanumeric with dash
    .replace(/^-+|-+$/g, '') // Trim leading/trailing dashes
    .slice(0, 80); // Max 80 chars

  return sanitized || 'project';
}

export function appendSlugSuffix(baseSlug: string, count: number): string {
  const suffix = `-${count}`;
  const maxBaseLength = 80 - suffix.length;
  const trimmedBase = baseSlug.slice(0, maxBaseLength).replace(/-+$/, '');
  return `${trimmedBase}${suffix}`;
}
