import 'server-only';

export async function readBoundedJson(request: Request, maximumBytes: number): Promise<{ value?: unknown; error?: Response }> {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) return { error: Response.json({ error: 'Request too large.' }, { status: 413, headers: { 'Cache-Control': 'no-store' } }) };
  if (!request.body) return { error: Response.json({ error: 'Invalid JSON.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } }) };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maximumBytes) { await reader.cancel(); return { error: Response.json({ error: 'Request too large.' }, { status: 413, headers: { 'Cache-Control': 'no-store' } }) }; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { value: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { error: Response.json({ error: 'Invalid JSON.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } }) };
  }
}

