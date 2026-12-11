/**
 * POST /api/went-wild — turn "what happened" into an itemized calorie estimate with Claude.
 * Body: { text: string, days?: string[] } (days: 2–7 day names like "Wed, Dec 3" for a multi-day estimate). Header: Authorization: Bearer <Supabase access token> (signed-in users only).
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

const MULTI = `
This time the user describes SEVERAL untracked days, listed below with their index. Give every line a "day" index from that list.
- Put each item on the day it happened. Things that repeat ("drinks every afternoon") become one line per day.
- For days or meals the text implies but doesn't detail (e.g. an all-inclusive trip, "ate out every night"), add a typical line for that meal so no day is left empty without reason. Keep labels clear, like "Resort breakfast buffet".
- low and high cover all the days together.`;

const MULTI_SCHEMA = {
  ...SCHEMA,
  properties: {
    ...SCHEMA.properties,
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, kcal: { type: 'integer' }, day: { type: 'integer' } },
        required: ['label', 'kcal', 'day'],
        additionalProperties: false,
      },
    },
  },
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
  let days: string[] = [];
  try {
    const body = (await request.json()) as { text?: unknown; days?: unknown };
    text = typeof body.text === 'string' ? body.text.trim() : '';
    if (Array.isArray(body.days)) days = body.days.filter((d): d is string => typeof d === 'string').map((d) => d.slice(0, 40));
  } catch {
    return json(400, { error: 'Bad request.' });
  }
  if (!text) return json(400, { error: 'Describe what you ate and drank first.' });
  if (text.length > MAX_TEXT) return json(400, { error: `Keep it under ${MAX_TEXT} characters.` });
  if (days.length > 7) return json(400, { error: 'Went wild covers up to 7 days at a time.' });
  const multi = days.length > 1;

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: multi ? `${SYSTEM}\n${MULTI}\n${days.map((d, i) => `${i}: ${d}`).join('\n')}` : SYSTEM,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: multi ? MULTI_SCHEMA : SCHEMA } },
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
