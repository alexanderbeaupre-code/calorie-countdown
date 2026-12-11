/**
 * POST /api/went-wild — turn "what happened" into an itemized calorie estimate with Claude.
 * Body: { text: string }. Header: Authorization: Bearer <Supabase access token> (signed-in users only).
 * Needs ANTHROPIC_API_KEY in the Vercel project's environment variables. WILD_MODEL overrides the model.
 */
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://svxmjsvymxaohoafcsbz.supabase.co';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_w-SK6P9lPNIe1oNg9ucuZA_fBmeuDUB';
const MODEL = process.env.WILD_MODEL || 'claude-opus-5-5';
const MAX_TEXT = 2000;

// Best effort per-instance limit: 20 estimates per user per hour.
const recent = new Map<string, number[]>();
function allowed(user: string): boolean {
  const now = Date.now();
  const hits = (recent.get(user) ?? []).filter((t) => now - t < 3600_000);
  if (hits.length >= 20) return false;
  recent.set(user, [...hits, now]);
  return true;
}

const SYSTEM = `You estimate calories for a calorie-tracking app. The user describes a day or night they could not track, usually eating out and drinking.
Return every food and drink as its own line with a realistic calorie estimate:
- Assume typical US restaurant and bar portions unless the text says otherwise. Restaurant food is usually richer than home cooking.
- Count each drink separately (e.g. "4 IPAs" is one line of 4 IPAs with the total for all four). Include mixers, sauces, bread, sides and late-night snacks that are mentioned.
- People tend to under-remember on nights like this, so lean slightly high rather than low, but don't invent items that weren't mentioned.
- Keep labels short and plain, like "Ribeye, 12 oz" or "4 IPAs".
- low and high are a realistic range for the whole total. note is one short sentence on the biggest uncertainty, or empty.
If the text describes no food or drink, return an empty items list.`;

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, kcal: { type: 'integer' } },
        required: ['label', 'kcal'],
        additionalProperties: false,
      },
    },
    low: { type: 'integer' },
    high: { type: 'integer' },
    note: { type: 'string' },
  },
  required: ['items', 'low', 'high', 'note'],
  additionalProperties: false,
};

const json = (status: number, body: unknown) => Response.json(body, { status });

export async function POST(request: Request): Promise<Response> {
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'Went wild isn’t set up yet (the server has no API key).' });

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Sign in to use Went wild.' });
  const { data, error } = await createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } }).auth.getUser(token);
  if (error || !data.user) return json(401, { error: 'Sign in to use Went wild.' });
  if (!allowed(data.user.id)) return json(429, { error: 'That’s a lot of estimates. Try again in a bit.' });

  let text = '';
  try {
    const body = (await request.json()) as { text?: unknown };
    text = typeof body.text === 'string' ? body.text.trim() : '';
  } catch {
    return json(400, { error: 'Bad request.' });
  }
  if (!text) return json(400, { error: 'Describe what you ate and drank first.' });
  if (text.length > MAX_TEXT) return json(400, { error: `Keep it under ${MAX_TEXT} characters.` });

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: text }],
    });
    if (response.stop_reason === 'refusal') return json(422, { error: 'Couldn’t estimate that one. Try describing just the food and drinks.' });
    const out = response.content.find((b) => b.type === 'text');
    if (!out || out.type !== 'text') return json(502, { error: 'No estimate came back. Try again.' });
    return json(200, JSON.parse(out.text));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'Busy right now. Try again in a minute.' });
    if (e instanceof Anthropic.AuthenticationError) return json(503, { error: 'Went wild isn’t set up correctly (API key).' });
    if (e instanceof Anthropic.APIError) return json(502, { error: 'The estimate failed. Try again.' });
    if (e instanceof SyntaxError) return json(502, { error: 'The estimate came back garbled. Try again.' });
    throw e;
  }
}
