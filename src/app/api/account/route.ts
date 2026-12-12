import { z } from 'zod';
import { authenticate, sameOrigin, setSession, user } from '@/server/account';
import { ApiFailure, json, parseRequest } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const credentials = {
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(8).max(128),
};
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('register'), ...credentials, name: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal('login'), ...credentials }),
  z.object({ action: z.literal('logout') }),
]);

function failure(error: unknown) {
  if (error instanceof ApiFailure) {
    return json({ error: error.message }, error.status, error.status === 429 ? { 'Retry-After': '60' } : undefined);
  }
  return json({ error: 'Кабинет временно недоступен. Повторите попытку позже.' }, 500);
}

export function GET(request: Request) {
  try {
    return json({ user: user(request) });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'Откройте кабинет на том же сайте.' }, 403);
  try {
    const body = await parseRequest(request, action);
    const account = body.action === 'logout' ? null :
      await authenticate(request, body.email, body.password, body.action === 'register' ? body.name : undefined);
    return json({ user: account }, 200, { 'Set-Cookie': setSession(request, account) });
  } catch (error) { return failure(error); }
}
