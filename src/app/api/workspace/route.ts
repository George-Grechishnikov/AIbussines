import { sameOrigin, user } from '@/server/account';
import { ApiFailure, json, parseRequest } from '@/server/http';
import { workspace, workspaceCommand } from '@/server/workspace';

export const runtime = 'nodejs';

async function handle(request: Request) {
  try {
    const write = request.method === 'POST';
    if (write && !sameOrigin(request)) return json({ error: 'Запрос с другого сайта отклонён.' }, 403);
    const account = user(request);
    if (!account) return json({ error: 'Войдите в личный кабинет.' }, 401);
    const command = write ? await parseRequest(request, workspaceCommand) : undefined;
    return json(workspace(account.id, command));
  } catch (error) {
    if (error instanceof ApiFailure) return json({ error: error.message }, error.status);
    return json({ error: 'Не удалось загрузить данные компании. Попробуйте ещё раз.' }, 500);
  }
}

export const GET = handle;
export const POST = handle;
