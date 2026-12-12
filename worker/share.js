// Share links: /api/share/<recipe id> answers with a tiny page that carries Open Graph tags
// (title, description, image) and sends the browser on to the recipe (/#/recipe/<id>).
// It sits behind the same Access check as every /api route: only link previews of people/crawlers
// that can pass the login will show; for others the link is still a working direct link.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function shareHtml(recipe, origin, id) {
  const target = `${origin}/#/recipe/${encodeURIComponent(id)}`;
  const title = (recipe && (recipe.title || recipe.titleEn)) || 'Feast';
  const description = ((recipe && (recipe.description || recipe.descriptionEn)) || 'A recipe on Feast').slice(0, 200);
  let image = recipe && typeof recipe.image === 'string' ? recipe.image : '';
  if (image.startsWith('/')) image = origin + image;
  if (!/^https?:\/\//.test(image)) image = '';
  const tags = [
    ['og:type', 'article'],
    ['og:site_name', 'Feast'],
    ['og:title', title],
    ['og:description', description],
    ['og:url', `${origin}/api/share/${encodeURIComponent(id)}`],
    ...(image ? [['og:image', image]] : []),
    ['twitter:card', image ? 'summary_large_image' : 'summary'],
  ];
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8" />
<title>${esc(title)} - Feast</title>
${tags.map(([k, v]) => `<meta property="${k}" content="${esc(v)}" />`).join('\n')}
<meta http-equiv="refresh" content="0;url=${esc(target)}" />
</head><body><a href="${esc(target)}">${esc(title)}</a>
<script>location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')});</script></body></html>`;
}

export async function handleShare(url, env) {
  const id = decodeURIComponent(url.pathname.slice('/api/share/'.length));
  let recipe = null;
  try {
    const raw = await env.FEAST.get('state');
    const list = raw ? JSON.parse(raw).data?.recipes : null;
    if (Array.isArray(list)) recipe = list.find((r) => r && r.id === id) || null;
  } catch { /* fall through: a plain redirect page */ }
  return new Response(shareHtml(recipe, url.origin, id), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
