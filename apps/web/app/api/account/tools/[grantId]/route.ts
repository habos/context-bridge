import { handleChangeScopes, handleDisconnectTool } from '@/lib/account';
import { getAccountRoutes } from '@/lib/account-server';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, ctx: RouteContext<'/api/account/tools/[grantId]'>) {
  const { grantId } = await ctx.params;
  return handleChangeScopes(getAccountRoutes(), req, grantId);
}

export async function DELETE(req: Request, ctx: RouteContext<'/api/account/tools/[grantId]'>) {
  const { grantId } = await ctx.params;
  return handleDisconnectTool(getAccountRoutes(), req, grantId);
}
