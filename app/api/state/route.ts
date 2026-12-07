import { db } from '@/lib/store'

export const dynamic = 'force-dynamic'

// Everything the UI shows, in one read. The browser polls this every 2 seconds.
export function GET() {
  return Response.json(db())
}
