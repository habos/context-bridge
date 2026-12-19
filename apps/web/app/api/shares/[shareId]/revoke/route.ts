import { handleRevokeShare } from '@/lib/shares';
import { getShareRoutes } from '@/lib/shares-server';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: RouteContext<'/api/shares/[shareId]/revoke'>) {
  const { shareId } = await ctx.params;
  return handleRevokeShare(getShareRoutes(), req, shareId);
}
