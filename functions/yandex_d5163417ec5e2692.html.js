const YANDEX_VERIFICATION_HTML = `<html>
    <head>
        <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
    </head>
    <body>Verification: d5163417ec5e2692</body>
</html>
`;

// Serve at root without Cloudflare Pages Pretty-URLs .html -> 308 redirect
export function onRequest(context) {
  const { method } = context.request;
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  return new Response(method === 'HEAD' ? null : YANDEX_VERIFICATION_HTML, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-cache'
    }
  });
}
