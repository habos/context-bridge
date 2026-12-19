import { handleDownload } from '@/lib/shares';
import { getShareRoutes } from '@/lib/shares-server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: RouteContext<'/api/shares/[shareId]/download'>) {
  const { shareId } = await ctx.params;
  return handleDownload(getShareRoutes(), req, shareId);
}
