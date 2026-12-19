import { handleChangeExpiry, handleShareDetail } from '@/lib/shares';
import { getShareRoutes } from '@/lib/shares-server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: RouteContext<'/api/shares/[shareId]'>) {
  const { shareId } = await ctx.params;
  return handleShareDetail(getShareRoutes(), req, shareId);
}

export async function PATCH(req: Request, ctx: RouteContext<'/api/shares/[shareId]'>) {
  const { shareId } = await ctx.params;
  return handleChangeExpiry(getShareRoutes(), req, shareId);
}
